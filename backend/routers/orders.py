"""M3 — Order & analytics.

Invariant (PRD §7):
1. Total dihitung backend dari harga di products — harga frontend tidak dipercaya.
2. Stok dicek sebelum order disimpan, dikurangi setelahnya.
3. Order + item disimpan dalam satu transaksi.
4. Hanya order completed yang dihitung sebagai revenue.
"""
import csv
import io
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, UploadFile, File
from pydantic import BaseModel

from helpers import db, ok, fail

router = APIRouter(tags=["orders"])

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
def create_order(body: OrderIn):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM customers WHERE id=%s", (body.customer_id,))
            if not cur.fetchone():
                raise HTTPException(404, detail=fail("NOT_FOUND", "Pelanggan tidak ditemukan"))
            if not body.items:
                raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Order harus punya item"))

            # cek stok + ambil harga dari database (frontend tidak dipercaya)
            total = 0
            checked = []
            for it in body.items:
                if it.quantity < 1:
                    raise HTTPException(400, detail=fail(
                        "VALIDATION_ERROR", f"Jumlah tidak valid untuk produk {it.product_id}"))
                cur.execute(
                    "SELECT id, name, stock, price, is_active FROM products "
                    "WHERE id=%s FOR UPDATE", (it.product_id,))
                p = cur.fetchone()
                if not p:
                    raise HTTPException(404, detail=fail(
                        "NOT_FOUND", f"Produk {it.product_id} tidak ditemukan"))
                if not p["is_active"] or p["stock"] < it.quantity:
                    raise HTTPException(400, detail=fail(
                        "INSUFFICIENT_STOCK",
                        f"Stok {p['name']} tersisa {p['stock']}"))
                checked.append({"product": p, "qty": it.quantity})
                total += p["price"] * it.quantity

            # satu transaksi: order + items + pengurangan stok
            cur.execute(
                "INSERT INTO orders (customer_id, channel, status, total) "
                "VALUES (%s, %s, 'pending', %s)",
                (body.customer_id, body.channel, total))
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
                page: int = 1, limit: int = 20):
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
            cur.execute(f"SELECT COUNT(*) AS n FROM orders o WHERE {wsql}", args)
            total = cur.fetchone()["n"]
            cur.execute(
                f"SELECT o.id, o.customer_id, c.name AS customer_name, o.channel, "
                f"o.status, o.total, o.created_at FROM orders o "
                f"JOIN customers c ON c.id = o.customer_id WHERE {wsql} "
                f"ORDER BY o.created_at DESC, o.id DESC LIMIT %s OFFSET %s",
                args + [limit, offset])
            rows = cur.fetchall()
    return ok({"rows": rows, "meta": {"page": page, "limit": limit, "total": total}})


@router.patch("/orders/{order_id}/status")
def update_status(order_id: int, body: StatusIn):
    new_status = body.status
    if new_status not in VALID_TRANSITIONS:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Status tidak dikenal"))
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT status FROM orders WHERE id=%s FOR UPDATE", (order_id,))
            o = cur.fetchone()
            if not o:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Order tidak ditemukan"))
            if new_status not in VALID_TRANSITIONS[o["status"]]:
                raise HTTPException(400, detail=fail(
                    "INVALID_TRANSITION",
                    f"Tidak bisa pindah dari {o['status']} ke {new_status}"))
            cur.execute("UPDATE orders SET status=%s WHERE id=%s", (new_status, order_id))
            # cancelled = kembalikan stok lewat tabel products (M2)
            if new_status == "cancelled":
                cur.execute(
                    "UPDATE products p JOIN order_items oi ON oi.product_id = p.id "
                    "SET p.stock = p.stock + oi.quantity WHERE oi.order_id = %s", (order_id,))
    return ok({"id": order_id, "status": new_status})


@router.post("/orders/import")
async def import_orders(file: UploadFile = File(...)):
    """Impor CSV laporan marketplace: kolom customer_id,channel,product_id,quantity."""
    raw = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(raw))
    imported, errors = 0, []
    with db() as conn:
        with conn.cursor() as cur:
            for i, row in enumerate(reader, 2):
                try:
                    cid = int(row["customer_id"])
                    pid = int(row["product_id"])
                    qty = int(row["quantity"])
                    cur.execute("SELECT price, stock FROM products WHERE id=%s", (pid,))
                    p = cur.fetchone()
                    if not p or p["stock"] < qty:
                        errors.append({"row": i, "message": "stok tidak cukup"})
                        continue
                    cur.execute(
                        "INSERT INTO orders (customer_id, channel, status, total) "
                        "VALUES (%s, %s, 'pending', %s)",
                        (cid, row.get("channel") or "manual", p["price"] * qty))
                    oid = cur.lastrowid
                    cur.execute(
                        "INSERT INTO order_items (order_id, product_id, quantity, unit_price) "
                        "VALUES (%s,%s,%s,%s)", (oid, pid, qty, p["price"]))
                    cur.execute("UPDATE products SET stock = stock - %s WHERE id=%s",
                                (qty, pid))
                    imported += 1
                except Exception as e:
                    errors.append({"row": i, "message": f"baris tidak valid ({e})"})
    return ok({"imported": imported, "failed": len(errors), "errors": errors[:20]})


# ---------- Analytics (dipakai M4) ----------

@router.get("/analytics/summary")
def analytics_summary():
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COALESCE(SUM(total),0) AS revenue, COUNT(*) AS orders_count "
                "FROM orders WHERE status='completed'")
            rev = cur.fetchone()
            cur.execute("SELECT COUNT(*) AS n FROM customers")
            customers_n = cur.fetchone()["n"]
            cur.execute("SELECT COUNT(*) AS n FROM products")
            products_n = cur.fetchone()["n"]
    now = datetime.now()
    period = {"from": (now - timedelta(days=30)).date().isoformat(), "to": now.date().isoformat()}
    return ok({"revenue": float(rev["revenue"]), "orders_count": rev["orders_count"],
               "customers_count": customers_n, "products_count": products_n,
               "period": period})


@router.get("/analytics/top-products")
def top_products(limit: int = 5, days: int = 30):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT oi.product_id, p.name AS product_name, "
                "SUM(oi.quantity) AS sold, SUM(oi.quantity * oi.unit_price) AS revenue "
                "FROM order_items oi "
                "JOIN orders o ON o.id = oi.order_id AND o.status='completed' "
                "JOIN products p ON p.id = oi.product_id "
                "WHERE o.created_at >= NOW() - INTERVAL %s DAY "
                "GROUP BY oi.product_id, p.name ORDER BY sold DESC LIMIT %s",
                (days, min(limit, 50)))
            rows = cur.fetchall()
    for r in rows:
        r["sold"], r["revenue"] = int(r["sold"]), float(r["revenue"])
    return ok(rows)


@router.get("/analytics/metrics")
def analytics_metrics():
    """Metrik untuk deteksi gap (dipakai M4)."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COALESCE(SUM(total),0) AS r FROM orders WHERE status='completed' "
                "AND created_at >= NOW() - INTERVAL 30 DAY")
            cur_rev = float(cur.fetchone()["r"])
            cur.execute(
                "SELECT COALESCE(SUM(total),0) AS r FROM orders WHERE status='completed' "
                "AND created_at >= NOW() - INTERVAL 60 DAY AND created_at < NOW() - INTERVAL 30 DAY")
            prev_rev = float(cur.fetchone()["r"])
            cur.execute(
                "SELECT COUNT(*) AS n FROM orders WHERE created_at >= NOW() - INTERVAL 30 DAY")
            orders_30 = cur.fetchone()["n"]
            cur.execute(
                "SELECT COUNT(*) AS n FROM orders WHERE status='cancelled' "
                "AND created_at >= NOW() - INTERVAL 30 DAY")
            cancelled_30 = cur.fetchone()["n"]
            cur.execute(
                "SELECT COUNT(*) AS total, "
                "SUM(CASE WHEN n > 1 THEN 1 ELSE 0 END) AS `repeat` "
                "FROM (SELECT customer_id, COUNT(*) AS n FROM orders GROUP BY customer_id) t")
            rp = cur.fetchone()
            repeat_rate = float(rp["repeat"] or 0) / rp["total"] if rp["total"] else 0.0
            # stok mati: ada stok, tidak laku 30 hari
            cur.execute(
                "SELECT p.id AS product_id, p.name AS product_name, p.stock "
                "FROM products p WHERE p.stock > 0 AND p.is_active = 1 AND p.id NOT IN ("
                "  SELECT DISTINCT oi.product_id FROM order_items oi "
                "  JOIN orders o ON o.id = oi.order_id "
                "  WHERE o.created_at >= NOW() - INTERVAL 30 DAY)")
            dead_stock = cur.fetchall()
            # best seller hampir habis
            cur.execute(
                "SELECT t.product_id, p.name AS product_name, t.sold, p.stock "
                "FROM (SELECT oi.product_id, SUM(oi.quantity) AS sold "
                "      FROM order_items oi JOIN orders o ON o.id = oi.order_id "
                "      WHERE o.status='completed' AND o.created_at >= NOW() - INTERVAL 30 DAY "
                "      GROUP BY oi.product_id) t "
                "JOIN products p ON p.id = t.product_id "
                "WHERE p.stock <= 5 ORDER BY t.sold DESC LIMIT 10")
            low_stock = cur.fetchall()
            cur.execute(
                "SELECT COUNT(*) AS n FROM customers c WHERE c.id NOT IN ("
                "  SELECT customer_id FROM orders WHERE created_at >= NOW() - INTERVAL 90 DAY)")
            inactive = cur.fetchone()["n"]
            cur.execute(
                "SELECT COALESCE(SUM(total),0) AS total_rev FROM orders WHERE status='completed'")
            total_rev = float(cur.fetchone()["total_rev"])
            cur.execute(
                "SELECT COALESCE(SUM(o.total),0) AS top_rev FROM ("
                "  SELECT customer_id, SUM(total) AS total FROM orders WHERE status='completed' "
                "  GROUP BY customer_id ORDER BY total DESC LIMIT 5) o")
            top_rev = float(cur.fetchone()["top_rev"])
    return ok({
        "revenue_current_30d": cur_rev,
        "revenue_previous_30d": prev_rev,
        "repeat_purchase_rate": round(repeat_rate, 2),
        "cancelled_rate_30d": round(cancelled_30 / orders_30, 2) if orders_30 else 0.0,
        "avg_order_value": round(cur_rev / orders_30, 2) if orders_30 else 0.0,
        "dead_stock": dead_stock,
        "best_sellers_low_stock": low_stock,
        "inactive_customers_90d": inactive,
        "top_customer_concentration": round(top_rev / total_rev, 2) if total_rev else 0.0,
    })
