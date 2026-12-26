"""SmartCommerce AI — backend FastAPI.

Modul: customers (M1), products (M2), orders+analytics (M3), AI engine (M4).
Semua angka dihitung SQL; AI hanya menjelaskan dan merekomendasikan.
Saat start di environment baru (mis. Railway), schema + seed loaded otomatis.
Data bisnis di-scope per owner (owner_id) — tiap akun punya tokonya sendiri.
"""
import os
import threading

import pymysql
from dotenv import load_dotenv
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from helpers import db
from routers import auth as auth_router
from routers import customers, products, orders, ai, imports as imports_router
from routers import ingest as ingest_router

load_dotenv()

FRONTEND_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    # domain Vercel otomatis diizinkan lewat env var tambahan bila perlu
    *[o.strip() for o in os.getenv("EXTRA_CORS_ORIGINS", "").split(",") if o.strip()],
]


def _ensure_insight_runs(cur):
    """AI analysis results table — always created IF NOT EXISTS (safe for
    populated databases; never resets data)."""
    cur.execute(
        "CREATE TABLE IF NOT EXISTS insight_runs ("
        "  id INT AUTO_INCREMENT PRIMARY KEY,"
        "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,"
        "  payload JSON"
        ")")


def _init_db():
    """Muat schema.sql + seed.sql sekali saat database masih kosong.
    Safe to call repeatedly: tables are IF NOT EXISTS, seed is checked first."""
    try:
        conn = pymysql.connect(
            host=os.getenv("DB_HOST", "localhost"),
            port=int(os.getenv("DB_PORT", "3306")),
            user=os.getenv("DB_USER", "root"),
            password=os.getenv("DB_PASSWORD", ""),
            database=os.getenv("DB_NAME", "railway"),
            autocommit=True,
        )
        with conn.cursor() as cur:
            _ensure_insight_runs(cur)
            cur.execute("SELECT COUNT(*) FROM information_schema.tables "
                        "WHERE table_schema = DATABASE() AND table_name = 'products'")
            if cur.fetchone()[0] == 0:
                for path in ("schema.sql", "seed.sql", "seed/seed.sql"):
                    if os.path.exists(path):
                        sql = open(path, encoding="utf-8").read()
                        # split per statement (our files have no special delimiters)
                        for stmt in sql.split(";"):
                            stmt = stmt.strip()
                            if stmt:
                                cur.execute(stmt)
                print("[init] schema + seed loaded")
            else:
                print("[init] database already populated — skipping seed")
        conn.close()
    except Exception as e:
        print(f"[init] DB init failed (backend keeps running): {e}")


app = FastAPI(title="SmartCommerce AI", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    # init in a separate thread so startup is not blocked by a slow DB
    def _start():
        _init_db()
        try:
            auth_router.ensure_users_table()
            auth_router.ensure_demo_user()
            auth_router.ensure_owner_columns()
            auth_router.purge_old_guests()
        except Exception as e:
            print(f"[auth] init failed: {e}")
        try:
            from import_engine import ensure_import_tables
            with db() as conn:
                with conn.cursor() as cur:
                    ensure_import_tables(cur)
            print("[imports] tables ready")
        except Exception as e:
            print(f"[imports] init failed: {e}")
        try:
            from connector_migrations import run_connector_migrations
            run_connector_migrations()
            print("[connectors] tables ready")
        except Exception as e:
            print(f"[connectors] init failed: {e}")
        try:
            from sync_engine import start_scheduler
            start_scheduler()
            print("[sync] scheduler ready")
        except Exception as e:
            print(f"[sync] scheduler failed: {e}")
    threading.Thread(target=_start, daemon=True).start()


@app.get("/")
def root():
    return {"success": True, "data": {"app": "SmartCommerce AI", "status": "running"}}


@app.post("/api/seed-demo")
def seed_demo(user: dict = Depends(auth_router.get_current_user)):
    """Muat data contoh untuk TOKO MILIK PEMANGGIL (per-owner, butuh login).
    Order historis + pelanggan contoh — hanya terlihat oleh akun ini."""
    import csv
    from metrics import recalc_segments
    csv_path = "seed/sample_orders.csv"
    if not os.path.exists(csv_path):
        return {"success": False, "error": {"code": "NOT_FOUND",
                "message": "sample_orders.csv not found"}}
    owner = user["id"]
    rows = list(csv.DictReader(open(csv_path, encoding="utf-8")))

    with db() as conn:
        with conn.cursor() as cur:
            # sudah punya order? jangan dobel
            cur.execute("SELECT COUNT(*) AS n FROM orders WHERE owner_id = %s", (owner,))
            if cur.fetchone()["n"] > 0:
                return {"success": False, "error": {
                    "code": "ALREADY_SEEDED",
                    "message": "Your store already has order data"}}

            # 1. produk contoh (kategori Serum/Cleanser sederhana) milik owner
            cur.execute(
                "SELECT COUNT(*) AS n FROM product_categories WHERE owner_id = %s", (owner,))
            if cur.fetchone()["n"] == 0:
                for cname in ("Serum", "Cleanser"):
                    cur.execute(
                        "INSERT INTO product_categories (name, description, owner_id) "
                        "VALUES (%s, %s, %s)", (cname, f"{cname} category", owner))
                cur.execute(
                    "SELECT id FROM product_categories WHERE owner_id = %s AND name='Serum'",
                    (owner,))
                cat_serum = cur.fetchone()["id"]
                cur.execute(
                    "SELECT id FROM product_categories WHERE owner_id = %s AND name='Cleanser'",
                    (owner,))
                cat_cleanser = cur.fetchone()["id"]
                sample_products = [
                    ("Serum Vitamin C", cat_serum, 149000, 24),
                    ("Serum Niacinamide", cat_serum, 94000, 31),
                    ("Serum Hyaluronic", cat_serum, 99000, 40),
                    ("Foam Cleanser Gentle", cat_cleanser, 90000, 18),
                    ("Oil Cleanser", cat_cleanser, 95000, 12),
                    ("Clay Mask", cat_cleanser, 89000, 25),
                ]
                for name, cat, price, stock in sample_products:
                    cur.execute(
                        "INSERT INTO products (category_id, sku, name, description, "
                        "price, stock, is_active, owner_id) "
                        "VALUES (%s,%s,%s,%s,%s,%s,1,%s)",
                        (cat, f"DEMO-{name.upper()[:12].replace(' ', '')}", name,
                         f"Product {name}", price, stock, owner))

            # 2. pelanggan contoh milik owner
            cur.execute("SELECT COUNT(*) AS n FROM customers WHERE owner_id = %s", (owner,))
            if cur.fetchone()["n"] == 0:
                sample_customers = [
                    ("Siti Aminah", "siti@example.com", "shopee"),
                    ("Budi Santoso", "budi@example.com", "tokopedia"),
                    ("Dewi Lestari", "dewi@example.com", "lazada"),
                    ("Agus Pratama", "agus@example.com", "manual"),
                    ("Rina Wulandari", "rina@example.com", "shopee"),
                ]
                for name, email, channel in sample_customers:
                    cur.execute(
                        "INSERT INTO customers (name, email, phone, channel, owner_id) "
                        "VALUES (%s,%s,%s,%s,%s)",
                        (name, email, f"0812{len(name) * 137711:09d}", channel, owner))

            # 3. order historis dari sample_orders.csv (id pelanggan di-remap)
            cur.execute("SELECT id FROM customers WHERE owner_id = %s ORDER BY id", (owner,))
            cust_ids = [r["id"] for r in cur.fetchall()]
            cur.execute("SELECT id, price FROM products WHERE owner_id = %s ORDER BY id",
                        (owner,))
            prod_rows = cur.fetchall()

            grouped: dict[str, list[dict]] = {}
            for r in rows:
                ref = (r.get("order_ref") or "").strip()
                if ref:
                    grouped.setdefault(ref, []).append(r)
            imported = 0
            for i, (ref, rrows) in enumerate(grouped.items()):
                head = rrows[0]
                cust = cust_ids[i % len(cust_ids)] if cust_ids else None
                if not cust:
                    break
                merged: dict[int, int] = {}
                for r in rrows:
                    pidx = int(r["product_id"]) % len(prod_rows) if prod_rows else 0
                    if not prod_rows:
                        break
                    merged[pidx] = merged.get(pidx, 0) + int(r["quantity"])
                total = 0
                items = []
                for pidx, qty in merged.items():
                    p = prod_rows[pidx]
                    total += p["price"] * qty
                    items.append((p["id"], qty, p["price"]))
                cur.execute(
                    "INSERT INTO orders (customer_id, channel, status, total, created_at, "
                    "owner_id) VALUES (%s,%s,%s,%s,%s,%s)",
                    (cust, head.get("channel") or "manual",
                     head.get("status") or "completed", total,
                     head.get("created_at") or None, owner))
                oid = cur.lastrowid
                for pid, qty, price in items:
                    cur.execute(
                        "INSERT INTO order_items (order_id, product_id, quantity, "
                        "unit_price) VALUES (%s,%s,%s,%s)", (oid, pid, qty, price))
                imported += 1

            recalc_segments(cur, owner)
    return {"success": True, "data": {"imported": imported}}


# router auth: login/register publik; /me memvalidasi token sendiri
app.include_router(auth_router.router, prefix="/api")
# semua router modul diproteksi get_current_user
_protected = [Depends(auth_router.get_current_user)]
app.include_router(customers.router, prefix="/api", dependencies=_protected)
app.include_router(products.router, prefix="/api", dependencies=_protected)
app.include_router(orders.router, prefix="/api", dependencies=_protected)
app.include_router(ai.router, prefix="/api", dependencies=_protected)
app.include_router(imports_router.router, prefix="/api", dependencies=_protected)
# ingest router: /keys, /settings, /channels use owner-auth per route;
# /v1/ingest/orders uses X-Api-Key (external systems) - no _protected
app.include_router(ingest_router.router, prefix="/api")
