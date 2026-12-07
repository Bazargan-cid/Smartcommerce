"""M4 — AI engine: deteksi gap (SQL) + penjelasan AI (RAG) + kampanye.

Pembagian aman (PRD §7): angka dan gap dihitung backend dengan SQL,
AI hanya menjelaskan dan merekomendasikan. Retrieval = query SQL biasa,
hasilnya disuntikkan ke prompt (RAG tanpa vector DB untuk MVP).

Perbaikan:
- AI diminta membalas JSON {"penjelasan", "rekomendasi"} dan diparse dengan aman.
- Gap dead_stock digabung satu gap (maks N produk), panggilan AI paralel.
- Gap ketujuh: konsentrasi revenue pada segelintir pelanggan.
- Hasil analisis terakhir disimpan di memori server untuk GET /insights.
- Semua ambang di metrics.THRESHOLDS.
"""
import asyncio
import json
import os
import re
from datetime import datetime

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from helpers import db, ok, fail
from metrics import compute_metrics, THRESHOLDS
from routers.auth import get_current_user, ai_rate_limit

router = APIRouter(tags=["ai"])

AI_API_KEY = os.getenv("AI_API_KEY", "")
AI_BASE_URL = os.getenv("AI_BASE_URL", "")
AI_MODEL = os.getenv("AI_MODEL", "")

def _save_insights(payload: dict, owner: int):
    """Simpan hasil analisis ke tabel insight_runs (bertahan setelah restart)."""
    try:
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute("INSERT INTO insight_runs (payload, owner_id) VALUES (%s, %s)",
                            (json.dumps(payload, default=str), owner))
    except Exception as e:
        print(f"[insights] failed to save to DB: {e}")


def _load_insights(owner: int) -> dict | None:
    """Ambil hasil analisis terakhir milik owner ini dari DB."""
    try:
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT payload, created_at FROM insight_runs "
                            "WHERE owner_id = %s ORDER BY id DESC LIMIT 1", (owner,))
                row = cur.fetchone()
                if row:
                    data = json.loads(row["payload"]) if isinstance(row["payload"], str)                         else row["payload"]
                    data["generated_at"] = str(row["created_at"])
                    return data
    except Exception as e:
        print(f"[insights] failed to read from DB: {e}")
    return None

# Default recommendation per gap type when AI output cannot be parsed
DEFAULT_RECS = {
    "dead_stock": "Create a bundle promo with best sellers or a discount for the product.",
    "best_seller_low_stock": "Restock now and hold promotions until stock is safe.",
    "inactive_customers": "Send a win-back campaign targeted at the inactive segment.",
    "low_repeat_purchase": "Run a loyalty program and a thank-you message after the first order.",
    "revenue_decline": "Find the product or segment causing the decline, then propose a campaign.",
    "high_cancellations": "Check stock, pricing, and the payment process.",
    "revenue_concentration": "Promote other products and acquire new customers.",
}

AI_TIMEOUT = 30  # detik per panggilan AI


def _extract_json_obj(text: str) -> dict | None:
    """Cari objek JSON di posisi mana pun dalam teks AI.
    Menangani: JSON murni, dibungkus ```json```, atau JSON di tengah kalimat."""
    cleaned = text.strip()
    m = re.search(r"```(?:json)?\s*(.*?)```", cleaned, re.S)
    if m:
        cleaned = m.group(1).strip()
    try:
        data = json.loads(cleaned)
        if isinstance(data, dict):
            return data
    except json.JSONDecodeError:
        pass
    # cari substring {...} yang parse-able (model kadang menambah teks pembuka/penutup)
    depth, start = 0, -1
    for i, ch in enumerate(cleaned):
        if ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start >= 0:
                try:
                    data = json.loads(cleaned[start:i + 1])
                    if isinstance(data, dict):
                        return data
                except json.JSONDecodeError:
                    pass
                start = -1
    return None


def _parse_ai_json(text: str, gap_type: str) -> tuple[str, str]:
    """Parse AI answers tolerantly. If no JSON is found at all,
    the whole text becomes the explanation + a default recommendation per gap type."""
    cleaned = text.strip()
    data = _extract_json_obj(cleaned)
    if data:
        def _fuzzy_key(d: dict, want: str) -> str:
            # kunci persis, atau kunci typo yang mirip (model kadang mengetik
            # "penjabelan" dsb.) — cocokkan bila 70% huruf awal sama
            if want in d:
                return str(d[want] or "").strip()
            for k, v in d.items():
                k = k.lower()
                if k.startswith(want[:4]) and want[:4] in k:
                    return str(v or "").strip()
            return ""
        penjelasan = _fuzzy_key(data, "penjelasan")
        rekomendasi = _fuzzy_key(data, "rekomendasi")
        # bila penjelasan kosong tapi ada konten lain, pakai teks bersih
        if not penjelasan:
            no_json = re.sub(r"[{}\"]", "", cleaned).strip()
            penjelasan = no_json or cleaned
        if not rekomendasi:
            rekomendasi = DEFAULT_RECS.get(gap_type, "Follow up on the explanation above.")
        return penjelasan, rekomendasi
    # strip leftover JSON artifacts (including unbalanced/truncated ones)
    cleaned = re.sub(r"\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}?", "", cleaned)
    cleaned = re.sub(r'"(?:penjelasan|rekomendasi)\s*":\s*', "", cleaned)
    cleaned = cleaned.replace("```json", "").replace("```", "").strip(" :,\n")
    return (cleaned or "AI replied in an unexpected format — see the gap's supporting data.",
            DEFAULT_RECS.get(gap_type, "Follow up on the explanation above."))


def _local_answer(prompt: str, gap_type: str) -> str:
    """Fallback deterministik bila AI_API_KEY kosong: format JSON yang sama."""
    lines = [l for l in prompt.splitlines() if l.strip()]
    keep = [l for l in lines if not l.startswith(("Gunakan", "Kamu", "Tulis", "Balas"))]
    data = " ".join(keep[-4:])
    return json.dumps({
        "penjelasan": f"[mode lokal — AI_API_KEY belum diisi] Ringkasan data nyata: {data}",
        "rekomendasi": DEFAULT_RECS.get(gap_type, "Follow up on the explanation above."),
    }, ensure_ascii=False)


async def call_ai(prompt: str, gap_type: str = "") -> tuple[str, str]:
    """Panggil model AI dan kembalikan (penjelasan, rekomendasi).
    Jika belum dikonfigurasi, pakai mode lokal supaya alur tetap jalan."""
    if AI_API_KEY and AI_BASE_URL:
        try:
            async with httpx.AsyncClient(timeout=AI_TIMEOUT) as client:
                resp = await client.post(
                    f"{AI_BASE_URL}/chat/completions",
                    headers={"Authorization": f"Bearer {AI_API_KEY}"},
                    json={"model": AI_MODEL,
                          "messages": [{"role": "user", "content": prompt}],
                          "temperature": 0.4})
                resp.raise_for_status()
                text = resp.json()["choices"][0]["message"]["content"]
                return _parse_ai_json(text, gap_type)
        except Exception:
            # fallback per gap bila AI failed/timed out
            penjelasan = "AI is currently unavailable — see the gap's supporting data."
            return penjelasan, DEFAULT_RECS.get(gap_type, "Follow up on the data above.")
    text = _local_answer(prompt, gap_type)
    return _parse_ai_json(text, gap_type)


# ---------- Deteksi gap (alur 0) ----------

@router.post("/insights/analyze")
async def analyze_insights(days: int = THRESHOLDS["days"],
                           user: dict = Depends(get_current_user)):
    """Backend menjalankan aturan gap dari data nyata (SQL), lalu semua gap
    explained by AI in parallel. AI never computes numbers."""
    ai_rate_limit(user["id"])
    t = THRESHOLDS

    with db() as conn:
        with conn.cursor() as cur:
            m = compute_metrics(cur, days, user["id"])

    gaps = []

    # 1. Stok mati — satu gap berisi maks N produk (urut nilai stok terbesar)
    if m["dead_stock"]:
        top = [
            {"product_id": d["product_id"], "product_name": d["product_name"],
             "stock": d["stock"]}
            for d in m["dead_stock"][:t["dead_stock_max"]]
        ]
        gaps.append({
            "id": "dead_stock", "type": "dead_stock", "priority": "high",
            "supporting_data": {"products": top, "total_products": m["dead_stock_total"]}})

    # 2. Best seller hampir habis
    for d in m["best_sellers_low_stock"]:
        gaps.append({
            "id": f"low_stock_{d['product_id']}", "type": "best_seller_low_stock",
            "priority": "high",
            "supporting_data": {"product_id": d["product_id"],
                                "product_name": d["product_name"],
                                "sold": int(d["sold"]), "stock": d["stock"]}})

    # 3. Inactive customers > 90 days (previously ordered)
    if m["inactive_customers"] > 0:
        gaps.append({
            "id": "inactive_customers", "type": "inactive_customers",
            "priority": "medium",
            "supporting_data": {"count": m["inactive_customers"]}})

    # 4. Repeat purchase rendah (order non-cancelled)
    if m["repeat_purchase_rate"] < t["repeat_rate"]:
        gaps.append({
            "id": "low_repeat_purchase", "type": "low_repeat_purchase",
            "priority": "medium",
            "supporting_data": {"rate": m["repeat_purchase_rate"]}})

    # 5. Revenue turun vs periode sebelumnya
    if (m["revenue_previous"] > 0
            and m["revenue_current"] < m["revenue_previous"] * t["revenue_decline"]):
        gaps.append({
            "id": "revenue_decline", "type": "revenue_decline", "priority": "high",
            "supporting_data": {"current": m["revenue_current"],
                                "previous": m["revenue_previous"]}})

    # 6. Banyak order dibatalkan
    if m["cancelled_rate"] > t["cancelled_rate"]:
        gaps.append({
            "id": "high_cancellations", "type": "high_cancellations",
            "priority": "medium",
            "supporting_data": {"rate": m["cancelled_rate"],
                                "cancelled": m["cancelled_count"]}})

    # 7. Konsentrasi revenue pada segelintir pelanggan
    if m["top_customer_concentration"] > t["concentration"]:
        gaps.append({
            "id": "revenue_concentration", "type": "revenue_concentration",
            "priority": "high",
            "supporting_data": {"top5_share": m["top_customer_concentration"]}})

    # Panggilan AI paralel untuk semua gap
    async def explain(g: dict) -> None:
        prompt = (
            "You are a marketing assistant for an online skincare store.\n"
            "Use ONLY the data below. Never invent numbers.\n"
            f"GAP: {g['type']} (prioritas {g['priority']})\n"
            f"DATA: {json.dumps(g['supporting_data'], default=str)}\n"
            'Reply ONLY JSON: {"penjelasan": "1-2 sentences", '
            '"rekomendasi": "1 concrete action"}')
        g["ai_explanation"], g["ai_recommendation"] = await call_ai(prompt, g["type"])

    if gaps:
        await asyncio.gather(*(explain(g) for g in gaps))

    result = {"generated_at": datetime.now().isoformat(), "gaps": gaps}
    _save_insights(result, user["id"])
    return ok(result)


@router.get("/insights")
def latest_insights(user: dict = Depends(get_current_user)):
    """Hasil analisis terakhir milik toko ini — bertahan setelah restart."""
    data = _load_insights(user["id"])
    if data is None:
        return ok({"generated_at": None, "gaps": []})
    return ok(data)


# ---------- Kampanye (alur 3: eksekusi RAG) ----------

class GenerateIn(BaseModel):
    goal: str
    product_id: int | None = None
    segment_id: int | None = None
    tone: str = "friendly"
    channel: str = "whatsapp"


class CampaignIn(BaseModel):
    name: str
    goal: str | None = None
    segment_id: int | None = None
    product_id: int | None = None
    channel: str | None = None
    tone: str | None = None
    insight_note: str | None = None
    content: str


@router.post("/marketing/generate")
async def marketing_generate(body: GenerateIn,
                             user: dict = Depends(get_current_user)):
    """RAG: ambil data nyata dulu (SQL), susun prompt, baru panggil AI.
    Konteks memuat kebiasaan beli segmen (rata-rata order, belanja, produk favorit)."""
    ai_rate_limit(user["id"])
    context = {}
    with db() as conn:
        with conn.cursor() as cur:
            if body.product_id:
                cur.execute("SELECT name, price, stock FROM products "
                            "WHERE id=%s AND owner_id=%s",
                            (body.product_id, user["id"]))
                context["product"] = cur.fetchone()
            if body.segment_id:
                cur.execute(
                    "SELECT s.id, s.name, COUNT(m.customer_id) AS customers_count "
                    "FROM customer_segments s "
                    "LEFT JOIN customer_segment_map m ON m.segment_id = s.id "
                    "WHERE s.id=%s GROUP BY s.id, s.name", (body.segment_id,))
                seg = cur.fetchone()
                if seg:
                    # kebiasaan beli segmen
                    cur.execute(
                        "SELECT COUNT(*) AS customers_with_orders, COALESCE(AVG(t.total),0) AS avg_spent "
                        "FROM (SELECT o.customer_id, SUM(o.total) AS total FROM orders o "
                        "      JOIN customer_segment_map m ON m.customer_id = o.customer_id "
                        "      WHERE m.segment_id=%s AND o.status != 'cancelled' "
                        "      GROUP BY o.customer_id) t", (body.segment_id,))
                    hab = cur.fetchone()
                    cur.execute(
                        "SELECT p.name, SUM(oi.quantity) AS qty FROM order_items oi "
                        "JOIN orders o ON o.id = oi.order_id "
                        "JOIN customer_segment_map m ON m.customer_id = o.customer_id "
                        "JOIN products p ON p.id = oi.product_id "
                        "WHERE m.segment_id=%s AND o.status != 'cancelled' "
                        "GROUP BY p.id ORDER BY qty DESC LIMIT 1", (body.segment_id,))
                    fav = cur.fetchone()
                    n = max(seg["customers_count"], 1)
                    context["segment"] = {
                        "name": seg["name"],
                        "customers_count": seg["customers_count"],
                        "avg_orders": round(hab["customers_with_orders"] / n, 1),
                        "avg_spent": round(float(hab["avg_spent"]), 0),
                        "favorite_product": fav["name"] if fav else None,
                    }
            cur.execute(
                "SELECT p.name FROM order_items oi "
                "JOIN orders o ON o.id = oi.order_id AND o.status='completed' "
                "JOIN products p ON p.id = oi.product_id "
                "WHERE o.created_at >= NOW() - INTERVAL 30 DAY AND o.owner_id = %s "
                "GROUP BY p.id ORDER BY SUM(oi.quantity) DESC LIMIT 1",
                (user["id"],))
            best = cur.fetchone()
            context["trend"] = {"best_seller_30d": best["name"] if best else None}

    prompt = (
        "You are a marketing assistant for an online skincare store.\n"
        "Gunakan HANYA data di bawah. Jangan mengarang harga atau stok.\n"
        f"PRODUK: {json.dumps(context.get('product'), default=str)}\n"
        f"SEGMEN: {json.dumps(context.get('segment'), default=str)}\n"
        f"TREN: {json.dumps(context['trend'], default=str)}\n"
        f"PERMINTAAN: {body.goal}, tone {body.tone}, channel {body.channel}\n"
        "Never offer discounts or numbers that are not present in REQUEST or the data.\n"
        'Balas HANYA JSON: {"konten": "teks kampanye siap kirim"}')

    if AI_API_KEY and AI_BASE_URL:
        try:
            async with httpx.AsyncClient(timeout=AI_TIMEOUT) as client:
                resp = await client.post(
                    f"{AI_BASE_URL}/chat/completions",
                    headers={"Authorization": f"Bearer {AI_API_KEY}"},
                    json={"model": AI_MODEL,
                          "messages": [{"role": "user", "content": prompt}],
                          "temperature": 0.4})
                resp.raise_for_status()
                text = resp.json()["choices"][0]["message"]["content"].strip()
                m = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
                if m:
                    text = m.group(1).strip()
                try:
                    konten = str(json.loads(text).get("konten", text))
                except json.JSONDecodeError:
                    konten = text
        except Exception:
            konten = "[AI unavailable] Rebuild the campaign from context data: " + \
                json.dumps(context, default=str)
    else:
        konten = ("[local mode — AI_API_KEY not set] Summary based on real data:\n"
                  f"PRODUK: {json.dumps(context.get('product'), default=str)}\n"
                  f"SEGMEN: {json.dumps(context.get('segment'), default=str)}\n"
                  f"TREN: {json.dumps(context['trend'], default=str)}\n"
                  f"PERMINTAAN: {body.goal}, tone {body.tone}, channel {body.channel}")

    # verifikasi ringan: angka Rp di teks dibandingkan harga di konteks
    warnings = []
    known = []
    if context.get("product"):
        known.append(float(context["product"]["price"]))
    if context.get("segment", {}).get("avg_spent"):
        known.append(float(context["segment"]["avg_spent"]))
    for rp in re.findall(r"Rp\s?([\d.,]+)", konten):
        try:
            val = float(rp.replace(".", "").replace(",", "."))
        except ValueError:
            continue
        if known and not any(abs(val - k) < 1 for k in known):
            warnings.append(f"Amount Rp {rp} does not match context data — please verify.")

    return ok({"generated_text": konten, "context_used": context, "warnings": warnings})


@router.post("/campaigns")
def save_campaign(body: CampaignIn, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO campaigns (name, goal, segment_id, product_id, channel, tone, "
                "insight_note, owner_id) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                (body.name, body.goal, body.segment_id, body.product_id, body.channel,
                 body.tone, body.insight_note, user["id"]))
            campaign_id = cur.lastrowid
            cur.execute(
                "INSERT INTO campaign_contents (campaign_id, content) VALUES (%s,%s)",
                (campaign_id, body.content))
    return ok({"campaign_id": campaign_id})


@router.get("/campaigns")
def list_campaigns(user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT c.id, c.name, c.goal, c.channel, c.tone, c.insight_note, c.created_at, "
                "s.name AS segment, cc.content "
                "FROM campaigns c "
                "LEFT JOIN customer_segments s ON s.id = c.segment_id "
                "LEFT JOIN campaign_contents cc ON cc.campaign_id = c.id "
                "WHERE c.owner_id = %s ORDER BY c.created_at DESC", (user["id"],))
            rows = cur.fetchall()
    return ok(rows)
