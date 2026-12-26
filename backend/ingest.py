"""Universal order ingest pipeline — one path for every data source
(file import, marketplace connector, developer API).

Core rule (fixes the import-only-inserts limitation): orders are UPSERTed.
When the same (owner, channel, external_order_id) arrives again with a
different status (marketplace orders change status after first import),
the existing order is UPDATED: status, raw_status, items, total, updated_at.
New orders are INSERTed. Everything is owner-scoped, historical imports
never touch stock, segments are recalculated after the batch.
"""
from datetime import datetime

from connectors.base import NormalizedOrder, OrderStatus
from helpers import db
from metrics import recalc_segments


def _find_customer(cur, owner: int, buyer, channel: str) -> int | None:
    """Match by external_id -> email -> phone -> name. Returns customer id or None."""
    if buyer.external_id:
        cur.execute(
            "SELECT id FROM customers WHERE owner_id=%s AND channel=%s "
            "AND external_id=%s", (owner, channel, buyer.external_id))
        row = cur.fetchone()
        if row:
            return row["id"]
    if buyer.email:
        cur.execute(
            "SELECT id FROM customers WHERE owner_id=%s AND email=%s",
            (owner, buyer.email))
        row = cur.fetchone()
        if row:
            # backfill external_id for future direct matches
            if buyer.external_id:
                cur.execute(
                    "UPDATE customers SET external_id=%s, channel=%s WHERE id=%s",
                    (buyer.external_id, channel, row["id"]))
            return row["id"]
    if buyer.phone:
        cur.execute(
            "SELECT id FROM customers WHERE owner_id=%s AND phone=%s",
            (owner, buyer.phone))
        row = cur.fetchone()
        if row:
            return row["id"]
    if buyer.name:
        cur.execute(
            "SELECT id FROM customers WHERE owner_id=%s AND name=%s",
            (owner, buyer.name))
        row = cur.fetchone()
        if row:
            return row["id"]
    return None


def _ensure_customer(cur, owner: int, buyer, channel: str,
                     fallback_name: str) -> int:
    cid = _find_customer(cur, owner, buyer, channel)
    if cid:
        return cid
    cur.execute(
        "INSERT INTO customers (name, email, phone, channel, owner_id, external_id) "
        "VALUES (%s,%s,%s,%s,%s,%s)",
        (buyer.name or fallback_name, buyer.email, buyer.phone, channel, owner,
         buyer.external_id))
    return cur.lastrowid


def _find_product(cur, owner: int, sku: str | None, name: str):
    if sku:
        cur.execute(
            "SELECT id, price FROM products WHERE owner_id=%s AND sku=%s",
            (owner, sku))
        row = cur.fetchone()
        if row:
            return row
    if name:
        cur.execute(
            "SELECT id, price FROM products WHERE owner_id=%s AND name=%s",
            (owner, name))
        row = cur.fetchone()
        if row:
            return row
    return None


def _ensure_general_category(cur, owner: int) -> int:
    cur.execute(
        "SELECT id FROM product_categories WHERE owner_id=%s AND name='General'",
        (owner,))
    row = cur.fetchone()
    if row:
        return row["id"]
    cur.execute(
        "INSERT INTO product_categories (name, description, owner_id) "
        "VALUES ('General', 'Imported products', %s)", (owner,))
    return cur.lastrowid


def _upsert_one(cur, owner: int, order: NormalizedOrder) -> str:
    """Upsert a single order. Returns 'created' | 'updated' | 'skipped'."""
    ext = order.external_order_id
    ch = order.channel[:20]

    # existing?
    cur.execute(
        "SELECT id, status, total FROM orders WHERE owner_id=%s AND channel=%s "
        "AND external_order_id=%s", (owner, ch, ext))
    existing = cur.fetchone()

    # resolve customer
    fallback_name = order.buyer.name or f"Customer {ext}"
    cust_id = _ensure_customer(cur, owner, order.buyer, ch, fallback_name)

    # resolve items against product pool
    total = 0.0
    resolved_items = []
    for it in order.items:
        prod = _find_product(cur, owner, it.sku, it.name)
        price = it.unit_price
        if prod:
            pid = prod["id"]
            if price is None:
                price = float(prod["price"])
        else:
            # create product (historical import, no stock effect)
            cat = _ensure_general_category(cur, owner)
            cur.execute(
                "INSERT INTO products (category_id, sku, name, description, "
                "price, stock, is_active, owner_id) VALUES (%s,%s,%s,%s,%s,0,1,%s)",
                (cat, it.sku, it.name or (it.sku or "Imported product"),
                 f"Imported: {it.name}", price if price is not None else 0, owner))
            pid = cur.lastrowid
            if price is None:
                price = 0.0
        qty_price = (price or 0.0)
        line_total = qty_price * it.quantity - (it.discount or 0.0)
        total += line_total
        resolved_items.append((pid, it.quantity, qty_price, it.discount or 0.0))

    # shipping fee & discount total (from source if provided)
    if order.shipping_fee:
        total += order.shipping_fee
    if order.discount_total:
        total -= order.discount_total
    if order.total_paid is not None and len(order.items) > 0:
        # trust source total when explicitly given
        total = order.total_paid
    total = round(max(total, 0.0), 2)

    status = order.status.value
    raw = order.raw_status
    created = order.created_at or datetime.now()

    if existing:
        # UPDATE path — status/items may have changed since first import
        cur.execute(
            "UPDATE orders SET customer_id=%s, status=%s, raw_status=%s, "
            "total=%s, currency=%s, updated_at=NOW() "
            "WHERE id=%s AND owner_id=%s",
            (cust_id, status, raw, total, order.currency, existing["id"], owner))
        oid = existing["id"]
        # replace items
        cur.execute("DELETE FROM order_items WHERE order_id=%s", (oid,))
        for pid, qty, price, _disc in resolved_items:
            cur.execute(
                "INSERT INTO order_items (order_id, product_id, quantity, unit_price) "
                "VALUES (%s,%s,%s,%s)", (oid, pid, qty, price))
        if existing["status"] == status and abs(float(existing["total"]) - total) < 0.01:
            return "skipped"
        return "updated"

    # INSERT path
    cur.execute(
        "INSERT INTO orders (customer_id, channel, status, raw_status, currency, "
        "total, created_at, owner_id, external_order_id) "
        "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
        (cust_id, ch, status, raw, order.currency, total, created, owner, ext))
    oid = cur.lastrowid
    for pid, qty, price, _disc in resolved_items:
        cur.execute(
            "INSERT INTO order_items (order_id, product_id, quantity, unit_price) "
            "VALUES (%s,%s,%s,%s)", (oid, pid, qty, price))
    return "created"


def ingest_orders(owner: int, orders: list[NormalizedOrder],
                  trigger: str = "manual") -> dict:
    """Upsert a batch of normalized orders for one owner.

    Returns summary {created, updated, skipped, errors[], warnings[]}.
    Each order commits in its own transaction; per-order errors are
    reported and do not fail the batch.
    """
    summary = {"created": 0, "updated": 0, "skipped": 0,
               "errors": [], "warnings": []}
    # currency warning (store settings vs order currency) — no conversion
    try:
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT currency FROM store_settings WHERE owner_id=%s", (owner,))
                row = cur.fetchone()
                store_currency = row["currency"] if row else "IDR"
    except Exception:
        store_currency = "IDR"
    seen_currencies = {o.currency for o in orders if o.currency}
    for c in seen_currencies:
        if c and c != store_currency:
            summary["warnings"].append(
                f"Orders in {c} differ from store currency {store_currency} "
                "(no conversion applied)")

    for idx, order in enumerate(orders):
        try:
            with db() as conn:
                with conn.cursor() as cur:
                    result = _upsert_one(cur, owner, order)
                    summary[result] += 1
        except Exception as e:
            summary["errors"].append(
                {"index": idx, "external_order_id": order.external_order_id,
                 "reason": str(e)[:200]})

    if summary["created"] or summary["updated"]:
        try:
            with db() as conn:
                with conn.cursor() as cur:
                    recalc_segments(cur, owner)
        except Exception as e:
            summary["warnings"].append(f"segment recalc failed: {e}")

    summary["trigger"] = trigger
    return summary
