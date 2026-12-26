"""Marketplace report import engine: 3-step flow (upload/preview -> dry-run -> confirm).

Data rules:
- statuses normalized via importer.STATUS_MAP
- products matched by SKU then name; new products created (price from report)
- customers matched by email -> phone -> name; new customers created
- dedup via external_order_id (UNIQUE(owner_id, channel, external_order_id)) —
  re-importing the same file adds zero duplicate orders
- historical orders never reduce stock; segments recalculated after commit
- all errors carry row number + reason, exportable as CSV
"""
import io
import csv as csv_mod
from datetime import datetime

from helpers import db
from importer import (parse_number, parse_date, normalize_status, MAX_FILE_BYTES,
                      MAX_ROWS, VALID_STATUSES)
from metrics import recalc_segments
from ingest import ingest_orders
from connectors.base import NormalizedOrder, OrderItem, BuyerInfo, OrderStatus

STATUS_OVERRIDES = {
    # editable per-import status normalization: raw value -> canonical
}

# ---------------------------------------------------------------------------
# Migration (idempotent, information_schema-based — MySQL & MariaDB safe)
# ---------------------------------------------------------------------------

def ensure_import_tables(cur):
    """import_mappings + external_order_id column on orders."""
    cur.execute(
        "SELECT COUNT(*) AS n FROM information_schema.tables "
        "WHERE table_schema = DATABASE() AND table_name = 'import_mappings'")
    if cur.fetchone()["n"] == 0:
        cur.execute(
            "CREATE TABLE import_mappings ("
            "  id INT AUTO_INCREMENT PRIMARY KEY,"
            "  owner_id INT NOT NULL,"
            "  channel VARCHAR(20) NOT NULL,"
            "  mapping JSON NOT NULL,"
            "  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,"
            "  UNIQUE KEY uq_import_mappings_owner_channel (owner_id, channel)"
            ")")
    cur.execute(
        "SELECT COUNT(*) AS n FROM information_schema.columns "
        "WHERE table_schema = DATABASE() AND table_name = 'orders' "
        "AND column_name = 'external_order_id'")
    if cur.fetchone()["n"] == 0:
        cur.execute("ALTER TABLE orders ADD COLUMN external_order_id VARCHAR(100) NULL")
    cur.execute(
        "SELECT COUNT(*) AS n FROM information_schema.statistics "
        "WHERE table_schema = DATABASE() AND table_name = 'orders' "
        "AND INDEX_NAME = 'uq_orders_owner_channel_ext'")
    if cur.fetchone()["n"] == 0:
        # only create when no duplicate (owner, channel, ext) already exists
        try:
            cur.execute(
                "ALTER TABLE orders ADD CONSTRAINT uq_orders_owner_channel_ext "
                "UNIQUE (owner_id, channel, external_order_id)")
        except Exception:
            pass  # duplicates from old imports — needs manual cleanup


# ---------------------------------------------------------------------------
# Row processing
# ---------------------------------------------------------------------------

def _cell(row: list, idx) -> str:
    if idx is None or idx >= len(row):
        return ""
    return str(row[idx]).strip()


def process_rows(owner: int, channel: str, rows, mapping: dict,
                 dry_run: bool = True):
    """rows: list[list[str]] data rows. mapping: canonical field -> column index.

    dry_run=True  -> validate only, return summary (nothing written)
    dry_run=False -> commit orders/items/customers/products + recalc segments
    """
    result = {
        "valid": 0, "skipped_duplicate": 0, "errors": [],
        "new_customers": 0, "new_products": 0,
        "status_overrides": {},
    }
    if len(rows) > MAX_ROWS:
        return {"fatal": f"File has {len(rows)} rows; the limit is {MAX_ROWS}."}

    # group rows by external order id (one order may span multiple item rows)
    grouped: dict[str, list[tuple[int, list]]] = {}
    for line_no, row in enumerate(rows, start=2):  # header = line 1
        ext_id = _cell(row, mapping.get("order_id"))
        if not ext_id:
            result["errors"].append({"row": line_no, "reason": "missing order id"})
            continue
        grouped.setdefault(ext_id, []).append((line_no, row))

    # fetch existing owner data once (match pools)
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, sku, name, price FROM products WHERE owner_id = %s",
                (owner,))
            products = cur.fetchall()
            cur.execute(
                "SELECT id, name, email, phone FROM customers WHERE owner_id = %s",
                (owner,))
            customers = cur.fetchall()
            cur.execute(
                "SELECT external_order_id FROM orders WHERE owner_id = %s "
                "AND channel = %s AND external_order_id IS NOT NULL",
                (owner, channel))
            existing_ext = {r["external_order_id"] for r in cur.fetchall()}
            cur.execute(
                "SELECT id FROM product_categories WHERE owner_id = %s AND name = 'General'",
                (owner,))
            gcat = cur.fetchone()

        def _find_product(sku: str, name: str):
            for p in products:
                if sku and p["sku"] and p["sku"].lower() == sku.lower():
                    return p, False
            for p in products:
                if name and p["name"] and p["name"].lower() == name.lower():
                    return p, False
            return None, True

        def _find_customer(email: str, phone: str, name: str):
            if email:
                for c in customers:
                    if (c["email"] or "").lower() == email.lower():
                        return c, False
            if phone:
                for c in customers:
                    if (c["phone"] or "").replace(" ", "") == phone.replace(" ", ""):
                        return c, False
            if name:
                for c in customers:
                    if (c["name"] or "").lower() == name.lower():
                        return c, False
            return None, True

        def _ensure_general_category(cur):
            if gcat:
                return gcat["id"]
            cur.execute(
                "INSERT INTO product_categories (name, description, owner_id) "
                "VALUES ('General', 'Imported products', %s)", (owner,))
            return cur.lastrowid

        committed = 0
        batch_orders = []
        for ext_id, entries in grouped.items():
            first_line, head_row = entries[0]
            # --- validate shared fields ---
            status_raw = _cell(head_row, mapping.get("status"))
            status = STATUS_OVERRIDES.get(status_raw) or normalize_status(status_raw)
            if not status:
                result["errors"].append({
                    "row": first_line,
                    "reason": f"unrecognized status '{status_raw}'"})
                continue
            if ext_id in existing_ext:
                result["skipped_duplicate"] += 1
                continue
            date_raw = _cell(head_row, mapping.get("order_date"))
            created = parse_date(date_raw)
            if created is None and date_raw:
                result["errors"].append({
                    "row": first_line, "reason": f"unparseable date '{date_raw}'"})
                continue
            # --- resolve customer ---
            email = _cell(head_row, mapping.get("customer_email"))
            phone = _cell(head_row, mapping.get("customer_phone"))
            cname = _cell(head_row, mapping.get("customer_name"))
            customer, is_new_c = _find_customer(email, phone, cname)
            # --- resolve items ---
            items = []       # (product_row, qty, price, is_new_p, line)
            items_ok = True
            for line_no, row in entries:
                sku = _cell(row, mapping.get("sku"))
                pname = _cell(row, mapping.get("product_name"))
                if not sku and not pname:
                    result["errors"].append({
                        "row": line_no, "reason": "missing both SKU and product name"})
                    items_ok = False
                    break
                qty_raw = _cell(row, mapping.get("quantity")) or "1"
                try:
                    qty = int(float(qty_raw.replace(",", ".")))
                except ValueError:
                    result["errors"].append({
                        "row": line_no, "reason": f"invalid quantity '{qty_raw}'"})
                    items_ok = False
                    break
                if qty < 1:
                    result["errors"].append({
                        "row": line_no, "reason": f"invalid quantity '{qty_raw}'"})
                    items_ok = False
                    break
                price = parse_number(_cell(row, mapping.get("unit_price")))
                product, is_new_p = _find_product(sku, pname)
                items.append({"sku": sku, "name": pname or (sku or "Imported product"),
                              "qty": qty, "price": price, "is_new": is_new_p,
                              "product": product, "line": line_no})
            if not items_ok or not items:
                continue

            if customer is None and is_new_c:
                result["new_customers"] += 1
            for it in items:
                if it["is_new"]:
                    result["new_products"] += 1
            result["valid"] += 1

            if dry_run:
                continue

            # --- commit via universal ingest pipeline (UPSERT) ---
            norm = NormalizedOrder(
                external_order_id=ext_id,
                channel=channel,
                created_at=created,
                status=OrderStatus(status),
                raw_status=status_raw or None,
                buyer=BuyerInfo(name=cname or None, email=email or None,
                                phone=phone or None),
                items=[OrderItem(sku=(it["sku"] or None),
                                 name=it["name"], quantity=it["qty"],
                                 unit_price=it["price"])
                       for it in items],
            )
            batch_orders.append(norm)
            existing_ext.add(ext_id)

        if batch_orders:
            summary = ingest_orders(owner, batch_orders, trigger="file_import")
            committed = summary["created"] + summary["updated"]
            for err in summary.get("errors", []):
                result["errors"].append({
                    "row": None, "reason": f"order {err.get('external_order_id')}: "
                                           f"{err.get('reason')}"})

    result["committed"] = committed if not dry_run else 0
    return result


def errors_to_csv(errors: list) -> str:
    out = io.StringIO()
    w = csv_mod.writer(out)
    w.writerow(["row", "reason"])
    for e in errors:
        w.writerow([e["row"], e["reason"]])
    return out.getvalue()
