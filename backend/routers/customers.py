"""M1 — Pelanggan & segmentasi."""
import csv
import io

from fastapi import APIRouter, HTTPException, UploadFile, File
from pydantic import BaseModel, EmailStr

from helpers import db, ok, fail

router = APIRouter(tags=["customers"])


class CustomerIn(BaseModel):
    name: str
    email: str
    phone: str | None = None
    address: str | None = None
    channel: str = "manual"


@router.get("/customers")
def list_customers(q: str = "", page: int = 1, limit: int = 20):
    limit = min(limit, 100)
    offset = (page - 1) * limit
    with db() as conn:
        with conn.cursor() as cur:
            like = f"%{q}%"
            cur.execute(
                "SELECT COUNT(*) AS n FROM customers WHERE name LIKE %s OR email LIKE %s",
                (like, like))
            total = cur.fetchone()["n"]
            cur.execute(
                "SELECT id, name, email, phone, channel, created_at FROM customers "
                "WHERE name LIKE %s OR email LIKE %s ORDER BY id LIMIT %s OFFSET %s",
                (like, like, limit, offset))
            rows = cur.fetchall()
    return ok({"rows": rows, "meta": {"page": page, "limit": limit, "total": total}})


@router.get("/customers/{customer_id}")
def get_customer(customer_id: int):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM customers WHERE id = %s", (customer_id,))
            c = cur.fetchone()
            if not c:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Pelanggan tidak ditemukan"))
            cur.execute(
                "SELECT s.id, s.name FROM customer_segment_map m "
                "JOIN customer_segments s ON s.id = m.segment_id WHERE m.customer_id = %s",
                (customer_id,))
            c["segments"] = cur.fetchall()
    return ok(c)


@router.post("/customers")
def create_customer(body: CustomerIn):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO customers (name, email, phone, address, channel) "
                "VALUES (%s, %s, %s, %s, %s)",
                (body.name, body.email, body.phone, body.address, body.channel))
            cid = cur.lastrowid
    return ok({"id": cid, **body.model_dump()})


@router.patch("/customers/{customer_id}")
def update_customer(customer_id: int, body: CustomerIn):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE customers SET name=%s, email=%s, phone=%s, address=%s, channel=%s "
                "WHERE id=%s",
                (body.name, body.email, body.phone, body.address, body.channel, customer_id))
            if cur.rowcount == 0:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Pelanggan tidak ditemukan"))
    return ok({"id": customer_id, **body.model_dump()})


@router.delete("/customers/{customer_id}")
def delete_customer(customer_id: int):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM customers WHERE id=%s", (customer_id,))
            if cur.rowcount == 0:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Pelanggan tidak ditemukan"))
    return ok({"deleted": customer_id})


@router.get("/customers/{customer_id}/orders")
def customer_orders(customer_id: int):
    """Riwayat pembelian — baca orders berdasarkan customer_id (dipakai M4)."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, channel, status, total, created_at FROM orders "
                "WHERE customer_id=%s ORDER BY created_at DESC", (customer_id,))
            orders = cur.fetchall()
            for o in orders:
                cur.execute(
                    "SELECT oi.product_id, p.name AS product_name, oi.quantity, oi.unit_price "
                    "FROM order_items oi JOIN products p ON p.id = oi.product_id "
                    "WHERE oi.order_id=%s", (o["id"],))
                o["items"] = cur.fetchall()
    return ok(orders)


@router.get("/segments")
def list_segments():
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT s.id, s.name, s.description, COUNT(m.customer_id) AS customers_count "
                "FROM customer_segments s "
                "LEFT JOIN customer_segment_map m ON m.segment_id = s.id "
                "GROUP BY s.id ORDER BY s.id")
            rows = cur.fetchall()
    return ok(rows)


@router.get("/segments/{segment_id}/customers")
def segment_customers(segment_id: int):
    """Daftar pelanggan dalam segmen — dipakai M4 untuk target kampanye."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, name FROM customer_segments WHERE id=%s", (segment_id,))
            seg = cur.fetchone()
            if not seg:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Segmen tidak ditemukan"))
            cur.execute(
                "SELECT c.id, c.name, c.email, "
                "COALESCE(o.orders_count, 0) AS orders_count, "
                "COALESCE(o.total_spent, 0) AS total_spent "
                "FROM customer_segment_map m "
                "JOIN customers c ON c.id = m.customer_id "
                "LEFT JOIN (SELECT customer_id, COUNT(*) AS orders_count, SUM(total) AS total_spent "
                "           FROM orders WHERE status='completed' GROUP BY customer_id) o "
                "  ON o.customer_id = c.id "
                "WHERE m.segment_id=%s ORDER BY total_spent DESC", (segment_id,))
            rows = cur.fetchall()
    return ok({"segment": seg, "customers": rows})


@router.post("/segments/recalculate")
def recalculate_segments():
    """Alur 4: hitung ulang segmen semua pelanggan dari riwayat order."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT c.id, COUNT(o.id) AS orders_count, "
                "COALESCE(SUM(CASE WHEN o.status='completed' THEN o.total END), 0) AS spent, "
                "MAX(o.created_at) AS last_order "
                "FROM customers c LEFT JOIN orders o ON o.customer_id = c.id "
                "GROUP BY c.id")
            stats = cur.fetchall()
            cur.execute("DELETE FROM customer_segment_map")
            assigned = {"VIP": 0, "aktif": 0, "tidak_aktif": 0, "baru": 0}
            seg_id = {"VIP": 1, "aktif": 2, "tidak_aktif": 3, "baru": 4}
            for s in stats:
                n = s["orders_count"]
                if n == 0:
                    seg = "baru"
                elif s["last_order"] and (
                        ( __import__("datetime").datetime.now() - s["last_order"]).days > 90):
                    seg = "tidak_aktif"
                elif n >= 4 and s["spent"] >= 1_000_000:
                    seg = "VIP"
                elif s["last_order"] and (
                        ( __import__("datetime").datetime.now() - s["last_order"]).days <= 30):
                    seg = "aktif"
                else:
                    seg = "tidak_aktif"
                assigned[seg] += 1
                cur.execute(
                    "INSERT INTO customer_segment_map (customer_id, segment_id) VALUES (%s, %s)",
                    (s["id"], seg_id[seg]))
    return ok({"assigned": assigned})


@router.post("/customers/import")
async def import_customers(file: UploadFile = File(...)):
    """Impor CSV pelanggan: kolom name,email,phone,address,channel."""
    raw = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(raw))
    imported, errors = 0, []
    with db() as conn:
        with conn.cursor() as cur:
            for i, row in enumerate(reader, 2):
                name, email = (row.get("name") or "").strip(), (row.get("email") or "").strip()
                if not name or "@" not in email:
                    errors.append({"row": i, "message": "nama atau email tidak valid"})
                    continue
                try:
                    cur.execute(
                        "INSERT INTO customers (name, email, phone, address, channel) "
                        "VALUES (%s,%s,%s,%s,%s)",
                        (name, email, (row.get("phone") or "").strip() or None,
                         (row.get("address") or "").strip() or None,
                         (row.get("channel") or "manual").strip()))
                    imported += 1
                except Exception:
                    errors.append({"row": i, "message": "email sudah terdaftar"})
    return ok({"imported": imported, "failed": len(errors), "errors": errors[:20]})
