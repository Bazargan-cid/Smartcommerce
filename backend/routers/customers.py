"""M1 — Pelanggan & segmentasi.

Perbaikan: 409 untuk email duplikat / hapus pelanggan ber-order, PATCH sebagian field,
list pelanggan memuat segments + orders_count + total_spent, recalc via metrics.py.
"""
import csv
import io
import re

import pymysql.err
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from pydantic import BaseModel
from typing import Optional

from helpers import db, ok, fail
from metrics import recalc_segments
from routers.auth import get_current_user

router = APIRouter(tags=["customers"])

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class CustomerIn(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    channel: Optional[str] = None


def _validate(body: CustomerIn):
    if body.email is not None and not EMAIL_RE.match(body.email):
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Invalid email format"))
    if body.name is not None and not body.name.strip():
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Name cannot be empty"))


def _dup(e: pymysql.err.IntegrityError):
    return HTTPException(409, detail=fail(
        "DUPLICATE_EMAIL", "Email already registered — gunakan email lain"))


@router.get("/customers")
def list_customers(q: str = "", page: int = 1, limit: int = 20,
                   user: dict = Depends(get_current_user)):
    limit = min(limit, 100)
    offset = (page - 1) * limit
    like = f"%{q}%"
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) AS n FROM customers "
                "WHERE (name LIKE %s OR email LIKE %s) AND owner_id = %s",
                (like, like, user["id"]))
            total = cur.fetchone()["n"]
            cur.execute(
                "SELECT c.id, c.name, c.email, c.phone, c.channel, c.created_at, "
                "  COALESCE(o.orders_count, 0) AS orders_count, "
                "  COALESCE(o.total_spent, 0) AS total_spent, "
                "  COALESCE(seg.names, '') AS segments "
                "FROM customers c "
                "LEFT JOIN (SELECT customer_id, COUNT(*) AS orders_count, "
                "           SUM(CASE WHEN status='completed' THEN total END) AS total_spent "
                "           FROM orders WHERE owner_id = %s GROUP BY customer_id) o ON o.customer_id = c.id "
                "LEFT JOIN (SELECT m.customer_id, GROUP_CONCAT(s.name ORDER BY s.id) AS names "
                "           FROM customer_segment_map m "
                "           JOIN customer_segments s ON s.id = m.segment_id "
                "           GROUP BY m.customer_id) seg ON seg.customer_id = c.id "
                "WHERE (c.name LIKE %s OR c.email LIKE %s) AND c.owner_id = %s "
                "ORDER BY total_spent DESC, c.id DESC LIMIT %s OFFSET %s",
                (user["id"], like, like, user["id"], limit, offset))
            rows = cur.fetchall()
    for r in rows:
        r["segments"] = [s for s in (r.pop("segments") or "").split(",") if s]
        r["total_spent"] = float(r["total_spent"])
    return ok({"rows": rows, "meta": {"page": page, "limit": limit, "total": total}})


@router.get("/customers/{customer_id}")
def get_customer(customer_id: int, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM customers WHERE id = %s AND owner_id = %s",
                        (customer_id, user["id"]))
            c = cur.fetchone()
            if not c:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Customer not found"))
            cur.execute(
                "SELECT s.id, s.name FROM customer_segment_map m "
                "JOIN customer_segments s ON s.id = m.segment_id WHERE m.customer_id = %s",
                (customer_id,))
            c["segments"] = cur.fetchall()
    return ok(c)


@router.post("/customers")
def create_customer(body: CustomerIn, user: dict = Depends(get_current_user)):
    _validate(body)
    if not body.name or not body.email:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Name and email are required"))
    try:
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO customers (name, email, phone, address, channel, owner_id) "
                    "VALUES (%s, %s, %s, %s, %s, %s)",
                    (body.name.strip(), body.email.strip(), body.phone, body.address,
                     body.channel or "manual", user["id"]))
                cid = cur.lastrowid
    except pymysql.err.IntegrityError:
        raise _dup(None)
    return ok({"id": cid, **{k: v for k, v in body.model_dump().items() if v is not None}})


@router.patch("/customers/{customer_id}")
def update_customer(customer_id: int, body: CustomerIn,
                    user: dict = Depends(get_current_user)):
    """PATCH sebagian field — hanya field yang dikirim yang diubah.
    Field yang dikirim kosong ("" / None) di-set NULL (bisa mengosongkan
    phone/address); fields that are not sent at all are left untouched."""
    _validate(body)
    dumped = body.model_dump()
    fields = {k: (v if v not in (None, "") else None)
              for k, v in dumped.items() if k in body.model_fields_set}
    if not fields:
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "No fields to update"))
    sets = ", ".join(f"{k}=%s" for k in fields)
    try:
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(f"UPDATE customers SET {sets} WHERE id=%s AND owner_id=%s",
                            (*fields.values(), customer_id, user["id"]))
                if cur.rowcount == 0:
                    cur.execute("SELECT id FROM customers WHERE id=%s AND owner_id=%s",
                                (customer_id, user["id"]))
                    if not cur.fetchone():
                        raise HTTPException(404, detail=fail(
                            "NOT_FOUND", "Customer not found"))
    except pymysql.err.IntegrityError:
        raise _dup(None)
    return ok({"id": customer_id, **fields})


@router.delete("/customers/{customer_id}")
def delete_customer(customer_id: int, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS n FROM orders WHERE customer_id=%s "
                        "AND owner_id=%s", (customer_id, user["id"]))
            if cur.fetchone()["n"] > 0:
                raise HTTPException(409, detail=fail(
                    "HAS_ORDERS", "Customer has order history — cannot be deleted"))
            cur.execute("DELETE FROM customers WHERE id=%s AND owner_id=%s",
                        (customer_id, user["id"]))
            if cur.rowcount == 0:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Customer not found"))
    return ok({"deleted": customer_id})


@router.get("/customers/{customer_id}/orders")
def customer_orders(customer_id: int, user: dict = Depends(get_current_user)):
    """Riwayat pembelian — baca orders berdasarkan customer_id (dipakai M4)."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM customers WHERE id = %s AND owner_id = %s",
                        (customer_id, user["id"]))
            if not cur.fetchone():
                raise HTTPException(404, detail=fail(
                    "NOT_FOUND", "Customer not found"))
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, channel, status, total, created_at FROM orders "
                "WHERE customer_id=%s AND owner_id=%s ORDER BY created_at DESC",
                (customer_id, user["id"]))
            orders = cur.fetchall()
            for o in orders:
                cur.execute(
                    "SELECT oi.product_id, p.name AS product_name, oi.quantity, oi.unit_price "
                    "FROM order_items oi JOIN products p ON p.id = oi.product_id "
                    "WHERE oi.order_id=%s", (o["id"],))
                o["items"] = cur.fetchall()
    return ok(orders)


@router.get("/segments")
def list_segments(user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT s.id, s.name, s.description, COUNT(m.customer_id) AS customers_count "
                "FROM customer_segments s "
                "LEFT JOIN customer_segment_map m "
                "  ON m.segment_id = s.id "
                "  AND m.customer_id IN (SELECT id FROM customers WHERE owner_id = %s) "
                "GROUP BY s.id ORDER BY s.id", (user["id"],))
            rows = cur.fetchall()
    return ok(rows)


@router.get("/segments/{segment_id}/customers")
def segment_customers(segment_id: int, user: dict = Depends(get_current_user)):
    """Daftar pelanggan dalam segmen — dipakai M4 untuk target kampanye."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, name FROM customer_segments WHERE id=%s", (segment_id,))
            seg = cur.fetchone()
            if not seg:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Segment not found"))
            cur.execute(
                "SELECT c.id, c.name, c.email, "
                "COALESCE(o.orders_count, 0) AS orders_count, "
                "COALESCE(o.total_spent, 0) AS total_spent "
                "FROM customer_segment_map m "
                "JOIN customers c ON c.id = m.customer_id "
                "LEFT JOIN (SELECT customer_id, COUNT(*) AS orders_count, SUM(total) AS total_spent "
                "           FROM orders WHERE status='completed' AND owner_id=%s GROUP BY customer_id) o "
                "  ON o.customer_id = c.id "
                "WHERE m.segment_id=%s AND c.owner_id=%s ORDER BY total_spent DESC",
                (user["id"], segment_id, user["id"]))
            rows = cur.fetchall()
    return ok({"segment": seg, "customers": rows})


@router.post("/segments/recalculate")
def recalculate_segments_route(user: dict = Depends(get_current_user)):
    """Alur 4: hitung ulang segmen semua pelanggan dari riwayat order."""
    with db() as conn:
        with conn.cursor() as cur:
            assigned = recalc_segments(cur, user["id"])
    return ok({"assigned": assigned})


@router.post("/customers/import")
async def import_customers(file: UploadFile = File(...),
                           user: dict = Depends(get_current_user)):
    """Impor CSV pelanggan: kolom name,email,phone,address,channel."""
    raw = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(raw))
    imported, errors = 0, []
    with db() as conn:
        with conn.cursor() as cur:
            for i, row in enumerate(reader, 2):
                name, email = (row.get("name") or "").strip(), (row.get("email") or "").strip()
                if not name or not EMAIL_RE.match(email):
                    errors.append({"row": i, "message": "name or email is invalid"})
                    continue
                try:
                    cur.execute(
                        "INSERT INTO customers (name, email, phone, address, channel, "
                        "owner_id) VALUES (%s,%s,%s,%s,%s,%s)",
                        (name, email, (row.get("phone") or "").strip() or None,
                         (row.get("address") or "").strip() or None,
                         (row.get("channel") or "manual").strip(), user["id"]))
                    imported += 1
                except pymysql.err.IntegrityError:
                    errors.append({"row": i, "message": "email sudah terdaftar"})
    return ok({"imported": imported, "failed": len(errors), "errors": errors[:20]})
