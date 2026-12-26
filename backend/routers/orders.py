"""M3 — Order & analytics.

Invariant (PRD §7):
1. Order totals are computed by the backend from prices in products — frontend prices are never trusted.
2. Stok dicek sebelum order disimpan, dikurangi setelahnya (order baru).
3. Order + item disimpan dalam satu transaksi.
4. Hanya order completed yang dihitung sebagai revenue.

Semua perhitungan metrik memakai backend/metrics.py (satu sumber kebenaran).
"""
import csv
import io
from datetime import datetime

import pymysql
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from pydantic import BaseModel

from helpers import db, ok, fail
from metrics import (compute_metrics, recalc_segments, analytics_summary_data,
                     by_channel_data, revenue_trend_data)
from routers.auth import get_current_user

router = APIRouter(tags=["orders"])

VALID_CHANNELS = ["shopee", "tokopedia", "lazada", "manual"]
VALID_STATUSES = ["pending", "paid", "shipped", "completed", "cancelled"]
VALID_TRANSITIONS = {
    "pending": {"paid", "cancelled"},
    "paid": {"shipped", "cancelled"},
    "shipped": {"completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
}


class OrderItemIn(BaseModel):
    product_id: int
    quantity: int


class OrderIn(BaseModel):
    customer_id: int
    channel: str = "manual"
    items: list[OrderItemIn]


class StatusIn(BaseModel):
    status: str


@router.post("/orders")
def create_order(body: OrderIn, user: dict = Depends(get_current_user)):
    if body.channel not in VALID_CHANNELS:
        raise HTTPException(400, detail=fail(
            "VALIDATION_ERROR", f"Channel '{body.channel}' is invalid "
            f"(must be one of: {', '.join(VALID_CHANNELS)})"))
    # gabungkan product_id yang sama dua kali sebelum insert (hindari tabrak UNIQUE)
    merged: dict[int, int] = {}
    for it in body.items:
        if it.quantity < 1:
            raise HTTPException(400, detail=fail(
                "VALIDATION_ERROR", f"Invalid quantity for product {it.product_id}"))
        merged[it.product_id] = merged.get(it.product_id, 0) + it.quantity

    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM customers WHERE id=%s AND owner_id=%s",
                    (body.customer_id, user["id"]))
            if not cur.fetchone():
                raise HTTPException(404, detail=fail("NOT_FOUND", "Customer not found"))
            if not merged:
                raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Order must contain at least one item"))

            # check stock + read prices from the database (frontend is never trusted)
            total = 0
            checked = []
            for pid, qty in merged.items():
                cur.execute(
                    "SELECT id, name, stock, price, is_active FROM products "
                    "WHERE id=%s AND owner_id=%s FOR UPDATE", (pid, user["id"]))
                p = cur.fetchone()
                if not p:
                    raise HTTPException(404, detail=fail(
                        "NOT_FOUND", f"Product {pid} not found"))
                if not p["is_active"] or p["stock"] < qty:
                    raise HTTPException(400, detail=fail(
                        "INSUFFICIENT_STOCK", f"Insufficient stock for {p['name']}: {p['stock']}"))
                checked.append({"product": p, "qty": qty})
                total += p["price"] * qty

            # satu transaksi: order + items + pengurangan stok
            cur.execute(
                "INSERT INTO orders (customer_id, channel, status, total, owner_id) "
                "VALUES (%s, %s, 'pending', %s, %s)",
                (body.customer_id, body.channel, total, user["id"]))
            order_id = cur.lastrowid
            for c in checked:
                cur.execute(
                    "INSERT INTO order_items (order_id, product_id, quantity, unit_price) "
                    "VALUES (%s, %s, %s, %s)",
                    (order_id, c["product"]["id"], c["qty"], c["product"]["price"]))
                cur.execute("UPDATE products SET stock = stock - %s WHERE id = %s",
                            (c["qty"], c["product"]["id"]))

            cur.execute(
                "SELECT oi.product_id, p.name AS product_name, oi.quantity, oi.unit_price "
                "FROM order_items oi JOIN products p ON p.id = oi.product_id "
                "WHERE oi.order_id = %s", (order_id,))
            items = cur.fetchall()
    return ok({"id": order_id, "customer_id": body.customer_id, "channel": body.channel,
               "status": "pending", "total": total, "items": items,
               "created_at": datetime.now().isoformat()})


@router.get("/orders")
def list_orders(status: str = "", channel: str = "", customer_id: int | None = None,
                page: int = 1, limit: int = 20,
                user: dict = Depends(get_current_user)):
    limit = min(limit, 100)
    offset = (page - 1) * limit
    where, args = ["1=1"], []
    if status:
        where.append("o.status = %s"); args.append(status)
    if channel:
        where.append("o.channel = %s"); args.append(channel)
    if customer_id:
        where.append("o.customer_id = %s"); args.append(customer_id)
    wsql = " AND ".join(where)
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(f"SELECT COUNT(*) AS n FROM orders o WHERE {wsql} "
                    f"AND o.owner_id = %s", args + [user["id"]])
            total = cur.fetchone()["n"]
            cur.execute(
                f"SELECT o.id, o.customer_id, c.name AS customer_name, o.channel, "
                f"o.status, o.raw_status, o.external_order_id, o.currency, o.total, "
                f"o.created_at FROM orders o "
                f"JOIN customers c ON c.id = o.customer_id WHERE {wsql} "
                f"AND o.owner_id = %s ORDER BY o.created_at DESC, o.id DESC "
                f"LIMIT %s OFFSET %s",
                args + [user["id"], limit, offset])
            rows = cur.fetchall()
    return ok({"rows": rows, "meta": {"page": page, "limit": limit, "total": total}})


@router.patch("/orders/{order_id}/status")
def update_status(order_id: int, body: StatusIn,
                  user: dict = Depends(get_current_user)):
    new_status = body.status
    if new_status not in VALID_STATUSES:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Unknown status"))
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT status FROM orders WHERE id=%s AND owner_id=%s "
                    "FOR UPDATE", (order_id, user["id"]))
            o = cur.fetchone()
            if not o:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Order not found"))
            if new_status not in VALID_TRANSITIONS[o["status"]]:
                raise HTTPException(400, detail=fail(
                    "INVALID_TRANSITION",
                    f"Cannot transition from {o['status']} ke {new_status}"))
            cur.execute("UPDATE orders SET status=%s WHERE id=%s AND owner_id=%s",
                            (new_status, order_id, user["id"]))
            # cancelled = kembalikan stok lewat tabel products (M2)
            if new_status == "cancelled":
                cur.execute(
                    "UPDATE products p JOIN order_items oi ON oi.product_id = p.id "
                    "SET p.stock = p.stock + oi.quantity WHERE oi.order_id = %s", (order_id,))
    return ok({"id": order_id, "status": new_status})


@router.post("/orders/import")
async def import_orders(file: UploadFile = File(...), adjust_stock: bool = False,
                        user: dict = Depends(get_current_user)):
    """Impor CSV laporan marketplace (order historis).

    Kolom: order_ref, customer_id, channel, status, created_at, product_id, quantity.
    - order_ref sama digabung menjadi satu order dengan beberapa item.
    - status default completed; created_at opsional (default sekarang).
    - Harga selalu dari tabel products, bukan dari CSV.
    - Stok TIDAK dikurangi untuk order historis (adjust_stock=false default).
    - Each order is its own transaction; per-row errors are reported without failing the rest.
    - Setelah selesai, segmen pelanggan dihitung ulang.
    """
    raw = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(raw))
    rows = list(reader)

    # kelompokkan per order_ref
    grouped: dict[str, list[dict]] = {}
    order_line: dict[str, dict] = {}
    for i, row in enumerate(rows, 2):
        ref = (row.get("order_ref") or "").strip()
        if not ref:
            continue
        grouped.setdefault(ref, []).append(row)
        order_line.setdefault(ref, {"first_row": i, "row": row})

    imported, total_items, errors = 0, 0, []
    with db() as conn:
        for ref, rrows in grouped.items():
            line = order_line[ref]["first_row"]
            head = rrows[0]
            try:
                cust = int(head.get("customer_id") or 0)
                channel = (head.get("channel") or "manual").strip().lower()
                status = (head.get("status") or "completed").strip().lower()
                created = (head.get("created_at") or "").strip() or None
                if channel not in VALID_CHANNELS:
                    raise ValueError(f"channel '{channel}' is invalid (baris {line})")
                if status not in VALID_STATUSES:
                    raise ValueError(f"status '{status}' is invalid (baris {line})")

                # gabungkan product_id yang sama dalam satu order_ref
                merged: dict[int, int] = {}
                for r in rrows:
                    pid = int(r["product_id"])
                    qty = int(r["quantity"])
                    if qty < 1:
                        raise ValueError(f"invalid quantity (baris {line})")
                    merged[pid] = merged.get(pid, 0) + qty

                conn.begin()
                with conn.cursor() as cur:
                    cur.execute("SELECT id FROM customers WHERE id=%s AND owner_id=%s",
                                (cust, user["id"]))
                    if not cur.fetchone():
                        raise ValueError(f"customer_id {cust} does not exist (baris {line})")
                    total = 0
                    items = []
                    for pid, qty in merged.items():
                        cur.execute("SELECT id, name, stock, price FROM products "
                                    "WHERE id=%s AND owner_id=%s", (pid, user["id"]))
                        p = cur.fetchone()
                        if not p:
                            raise ValueError(f"product_id {pid} does not exist (baris {line})")
                        total += p["price"] * qty
                        items.append((pid, qty, p["price"], p["name"], p["stock"]))
                    cur.execute(
                        "INSERT INTO orders (customer_id, channel, status, total, created_at, "
                        "owner_id) VALUES (%s,%s,%s,%s,%s,%s)",
                        (cust, channel, status, total, created or datetime.now(), user["id"]))
                    oid = cur.lastrowid
                    for pid, qty, price, name, stock in items:
                        if adjust_stock and stock < qty:
                            raise ValueError(
                                f"insufficient stock: {name} has {stock} left (baris {line})")
                        cur.execute(
                            "INSERT INTO order_items (order_id, product_id, quantity, "
                            "unit_price) VALUES (%s,%s,%s,%s)", (oid, pid, qty, price))
                        if adjust_stock:
                            cur.execute(
                                "UPDATE products SET stock = stock - %s WHERE id=%s",
                                (qty, pid))
                    conn.commit()
                    imported += 1
                    total_items += len(items)
            except ValueError as e:
                conn.rollback()
                errors.append({"row": line, "message": str(e)})
            except pymysql.MySQLError:
                conn.rollback()
                errors.append({"row": line, "message": "failed to save to database"})
        # hitung ulang segmen setelah impor
        with conn.cursor() as cur:
            assigned = recalc_segments(cur, user["id"])

    return ok({"imported": imported, "items": total_items,
               "failed": len(errors), "errors": errors[:20],
               "segments_recalculated": assigned})


# ---------- Analytics (dipakai M4 dan frontend) ----------

@router.get("/analytics/summary")
def analytics_summary(days: str = "30", channel: str = "",
                       user: dict = Depends(get_current_user)):
    """Ringkasan dashboard. days: 7/30/90/all; channel kosong = semua.
    revenue_previous = periode sebelumnya dengan panjang sama."""
    if days not in ("7", "30", "90", "all"):
        raise HTTPException(400, detail=fail(
            "VALIDATION_ERROR", "days must be 7, 30, 90, or all"))
    if channel and channel not in VALID_CHANNELS:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "invalid channel"))
    with db() as conn:
        with conn.cursor() as cur:
            data = analytics_summary_data(cur, days, channel or None, user["id"])
    return ok(data)


def _days_param(days: str = "30") -> int:
    """Terima 'all' / angka — 'all' dipetakan ke 365 (grafik 1 tahun)."""
    if days == "all":
        return 365
    try:
        return max(1, min(int(days), 3650))
    except ValueError:
        return 30


@router.get("/analytics/by-channel")
def analytics_by_channel(days: str = "30",
                         user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            rows = by_channel_data(cur, _days_param(days), user["id"])
    return ok(rows)


@router.get("/analytics/revenue-trend")
def analytics_revenue_trend(days: str = "30", channel: str = "",
                               user: dict = Depends(get_current_user)):
    """Revenue harian; tanggal kosong diisi 0. Terima 'all' (365 hari)."""
    if channel and channel not in VALID_CHANNELS:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "invalid channel"))
    with db() as conn:
        with conn.cursor() as cur:
            rows = revenue_trend_data(cur, _days_param(days), channel or None, user["id"])
    return ok(rows)


@router.get("/analytics/top-products")
def top_products(limit: int = 5, days: str = "30",
                 user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT oi.product_id, p.name AS product_name, "
                "SUM(oi.quantity) AS sold, SUM(oi.quantity * oi.unit_price) AS revenue "
                "FROM order_items oi "
                "JOIN orders o ON o.id = oi.order_id AND o.status='completed' "
                "JOIN products p ON p.id = oi.product_id "
                "WHERE o.created_at >= NOW() - INTERVAL %s DAY AND o.owner_id = %s "
                "GROUP BY oi.product_id, p.name ORDER BY sold DESC LIMIT %s",
                (_days_param(days), user["id"], min(limit, 50)))
            rows = cur.fetchall()
    for r in rows:
        r["sold"], r["revenue"] = int(r["sold"]), float(r["revenue"])
    return ok(rows)


@router.get("/analytics/metrics")
def analytics_metrics(days: str = "30", user: dict = Depends(get_current_user)):
    """Metrik untuk deteksi gap (dipakai M4) — memakai metrics.py bersama."""
    with db() as conn:
        with conn.cursor() as cur:
            m = compute_metrics(cur, _days_param(days), user["id"])
    return ok(m)
