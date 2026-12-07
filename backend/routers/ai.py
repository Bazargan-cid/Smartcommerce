"""M4 — AI engine: deteksi gap (SQL) + penjelasan AI (RAG) + kampanye.

Pembagian aman (PRD §7): angka dan gap dihitung backend dengan SQL,
AI hanya menjelaskan dan merekomendasikan. Retrieval = query SQL biasa,
hasilnya disuntikkan ke prompt (RAG tanpa vector DB untuk MVP).
"""
import os
from datetime import datetime

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from helpers import db, ok, fail

router = APIRouter(tags=["ai"])

AI_API_KEY = os.getenv("AI_API_KEY", "")
AI_BASE_URL = os.getenv("AI_BASE_URL", "")
AI_MODEL = os.getenv("AI_MODEL", "")


async def call_ai(prompt: str) -> str:
    """Panggil model AI. Jika belum dikonfigurasi, pakai penjelasan template
    berbasis data (supaya alur tetap jalan untuk demo)."""
    if AI_API_KEY and AI_BASE_URL:
        try:
            async with httpx.AsyncClient(timeout=60) as client:
                resp = await client.post(
                    f"{AI_BASE_URL}/chat/completions",
                    headers={"Authorization": f"Bearer {AI_API_KEY}"},
                    json={"model": AI_MODEL,
                          "messages": [{"role": "user", "content": prompt}],
                          "temperature": 0.4})
                resp.raise_for_status()
                return resp.json()["choices"][0]["message"]["content"]
        except Exception as e:
            raise HTTPException(502, detail=fail("AI_UNAVAILABLE", f"AI API gagal: {e}"))
    return _local_answer(prompt)


def _local_answer(prompt: str) -> str:
    """Fallback deterministik: ekstrak bagian PERMINTAAN + ringkas data prompt."""
    lines = [l for l in prompt.splitlines() if l.strip()]
    keep = [l for l in lines if not l.startswith(("Gunakan", "Kamu", "Tulis"))]
    return ("[mode lokal — AI_API_KEY belum diisi] Ringkasan berdasarkan data nyata:\n"
            + "\n".join(keep[-6:])
            + "\nRekomendasi: tutup gap dengan promo yang menyasar data di atas.")


# ---------- Deteksi gap (alur 0) ----------

@router.post("/insights/analyze")
async def analyze_insights(days: int = 30):
    """Backend menjalankan aturan gap dari data nyata (SQL), lalu hasilnya
    dikirim ke AI untuk penjelasan & rekomendasi. AI tidak menghitung angka."""
    gaps = []
    with db() as conn:
        with conn.cursor() as cur:
            # 1. Stok mati
            cur.execute(
                "SELECT p.id AS product_id, p.name AS product_name, p.stock "
                "FROM products p WHERE p.stock > 0 AND p.is_active=1 AND p.id NOT IN ("
                "  SELECT DISTINCT oi.product_id FROM order_items oi "
                "  JOIN orders o ON o.id = oi.order_id "
                "  WHERE o.created_at >= NOW() - INTERVAL %s DAY)", (days,))
            for r in cur.fetchall():
                gaps.append({"id": f"dead_stock_{r['product_id']}", "type": "dead_stock",
                             "priority": "high", "supporting_data": r})
            # 2. Best seller hampir habis
            cur.execute(
                "SELECT t.product_id, p.name AS product_name, t.sold, p.stock FROM ("
                "  SELECT oi.product_id, SUM(oi.quantity) AS sold FROM order_items oi "
                "  JOIN orders o ON o.id = oi.order_id AND o.status='completed' "
                "  WHERE o.created_at >= NOW() - INTERVAL %s DAY GROUP BY oi.product_id) t "
                "JOIN products p ON p.id = t.product_id WHERE p.stock <= 5 "
                "ORDER BY t.sold DESC LIMIT 10", (days,))
            for r in cur.fetchall():
                gaps.append({"id": f"low_stock_{r['product_id']}",
                             "type": "best_seller_low_stock", "priority": "high",
                             "supporting_data": r})
            # 3. Pelanggan tidak aktif > 90 hari
            cur.execute(
                "SELECT COUNT(*) AS n FROM customers c WHERE c.id NOT IN ("
                "  SELECT customer_id FROM orders WHERE created_at >= NOW() - INTERVAL 90 DAY)")
            n = cur.fetchone()["n"]
            if n > 0:
                gaps.append({"id": "inactive_customers", "type": "inactive_customers",
                             "priority": "medium", "supporting_data": {"count": n}})
            # 4. Repeat purchase rendah
            cur.execute(
                "SELECT COUNT(*) AS total, SUM(CASE WHEN n > 1 THEN 1 ELSE 0 END) AS `repeat` "
                "FROM (SELECT customer_id, COUNT(*) AS n FROM orders GROUP BY customer_id) t")
            rp = cur.fetchone()
            rate = float(rp["repeat"] or 0) / rp["total"] if rp["total"] else 0
            if rate < 0.5:
                gaps.append({"id": "low_repeat_purchase", "type": "low_repeat_purchase",
                             "priority": "medium",
                             "supporting_data": {"rate": round(rate, 2),
                                                 "customers": rp["total"]}})
            # 5. Revenue turun
            cur.execute(
                "SELECT COALESCE(SUM(total),0) AS r FROM orders WHERE status='completed' "
                "AND created_at >= NOW() - INTERVAL 30 DAY")
            cur_rev = float(cur.fetchone()["r"])
            cur.execute(
                "SELECT COALESCE(SUM(total),0) AS r FROM orders WHERE status='completed' "
                "AND created_at >= NOW() - INTERVAL 60 DAY "
                "AND created_at < NOW() - INTERVAL 30 DAY")
            prev_rev = float(cur.fetchone()["r"])
            if prev_rev > 0 and cur_rev < prev_rev * 0.8:
                gaps.append({"id": "revenue_decline", "type": "revenue_decline",
                             "priority": "high",
                             "supporting_data": {"current": cur_rev, "previous": prev_rev}})
            # 6. Banyak order dibatalkan
            cur.execute(
                "SELECT COUNT(*) AS n FROM orders WHERE created_at >= NOW() - INTERVAL 30 DAY")
            orders_30 = cur.fetchone()["n"]
            cur.execute(
                "SELECT COUNT(*) AS n FROM orders WHERE status='cancelled' "
                "AND created_at >= NOW() - INTERVAL 30 DAY")
            canc = cur.fetchone()["n"]
            rate_c = canc / orders_30 if orders_30 else 0
            if rate_c > 0.05:
                gaps.append({"id": "high_cancellations", "type": "high_cancellations",
                             "priority": "medium",
                             "supporting_data": {"rate": round(rate_c, 2),
                                                 "cancelled": canc}})

    # AI menjelaskan tiap gap — RAG: data nyata masuk prompt
    for g in gaps:
        prompt = (
            "Kamu asisten marketing toko online skincare.\n"
            "Gunakan HANYA data di bawah. Jangan mengarang angka.\n"
            f"GAP: {g['type']} (prioritas {g['priority']})\n"
            f"DATA: {g['supporting_data']}\n"
            "Jelaskan gap ini dalam 1-2 kalimat, lalu beri 1 rekomendasi tindakan konkret.")
        g["ai_explanation"], g["ai_recommendation"] = _split_explanation(
            await call_ai(prompt))

    result = {"generated_at": datetime.now().isoformat(), "gaps": gaps}
    return ok(result)


def _split_explanation(text: str):
    parts = text.split("Rekomendasi:")
    if len(parts) == 2:
        return parts[0].strip(), parts[1].strip()
    return text.strip(), "Lihat penjelasan di atas."


@router.get("/insights")
def latest_insights():
    """Riwayat sederhana: hitung ulang ringkasan gap terakhir."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT (SELECT COUNT(*) FROM products WHERE stock <= 5) AS low_stock_products, "
                "(SELECT COUNT(*) FROM customers c WHERE c.id NOT IN ("
                "  SELECT customer_id FROM orders WHERE created_at >= NOW() - INTERVAL 90 DAY)"
                ") AS inactive_customers, "
                "(SELECT COALESCE(SUM(total),0) FROM orders WHERE status='completed' "
                " AND created_at >= NOW() - INTERVAL 30 DAY) AS revenue_30d")
            summary = cur.fetchone()
    return ok({"summary": summary})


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
async def marketing_generate(body: GenerateIn):
    """RAG: ambil data nyata dulu (SQL), susun prompt, baru panggil AI."""
    context = {}
    with db() as conn:
        with conn.cursor() as cur:
            if body.product_id:
                cur.execute("SELECT name, price, stock FROM products WHERE id=%s",
                            (body.product_id,))
                context["product"] = cur.fetchone()
            if body.segment_id:
                cur.execute(
                    "SELECT s.name, COUNT(m.customer_id) AS customers_count "
                    "FROM customer_segments s "
                    "LEFT JOIN customer_segment_map m ON m.segment_id = s.id "
                    "WHERE s.id=%s GROUP BY s.name", (body.segment_id,))
                context["segment"] = cur.fetchone()
            cur.execute(
                "SELECT p.name FROM order_items oi "
                "JOIN orders o ON o.id = oi.order_id AND o.status='completed' "
                "JOIN products p ON p.id = oi.product_id "
                "WHERE o.created_at >= NOW() - INTERVAL 30 DAY "
                "GROUP BY p.id ORDER BY SUM(oi.quantity) DESC LIMIT 1")
            best = cur.fetchone()
            context["trend"] = {"best_seller_30d": best["name"] if best else None}

    prompt = (
        "Kamu asisten marketing toko online skincare.\n"
        "Gunakan HANYA data di bawah. Jangan mengarang harga atau stok.\n"
        f"PRODUK: {context.get('product')}\n"
        f"SEGMEN: {context.get('segment')}\n"
        f"TREN: {context['trend']}\n"
        f"PERMINTAAN: {body.goal}, tone {body.tone}, channel {body.channel}\n"
        "Tulis konten kampanye.")
    text = await call_ai(prompt)
    return ok({"generated_text": text, "context_used": context})


@router.post("/campaigns")
def save_campaign(body: CampaignIn):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO campaigns (name, goal, segment_id, product_id, channel, tone, "
                "insight_note) VALUES (%s,%s,%s,%s,%s,%s,%s)",
                (body.name, body.goal, body.segment_id, body.product_id, body.channel,
                 body.tone, body.insight_note))
            campaign_id = cur.lastrowid
            cur.execute(
                "INSERT INTO campaign_contents (campaign_id, content) VALUES (%s,%s)",
                (campaign_id, body.content))
    return ok({"campaign_id": campaign_id})


@router.get("/campaigns")
def list_campaigns():
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT c.id, c.name, c.goal, c.channel, c.tone, c.insight_note, c.created_at, "
                "s.name AS segment, cc.content "
                "FROM campaigns c "
                "LEFT JOIN customer_segments s ON s.id = c.segment_id "
                "LEFT JOIN campaign_contents cc ON cc.campaign_id = c.id "
                "ORDER BY c.created_at DESC")
            rows = cur.fetchall()
    return ok(rows)
