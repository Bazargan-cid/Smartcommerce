"""SmartCommerce AI — backend FastAPI.

Modul: customers (M1), products (M2), orders+analytics (M3), AI engine (M4).
Semua angka dihitung SQL; AI hanya menjelaskan dan merekomendasikan.
Saat start di environment baru (mis. Railway), schema + seed dimuat otomatis.
"""
import os
import threading

import pymysql
from dotenv import load_dotenv
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from helpers import db
from routers import auth as auth_router
from routers import customers, products, orders, ai

load_dotenv()

FRONTEND_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    # domain Vercel otomatis diizinkan lewat env var tambahan bila perlu
    *[o.strip() for o in os.getenv("EXTRA_CORS_ORIGINS", "").split(",") if o.strip()],
]


def _ensure_insight_runs(cur):
    """Tabel hasil analisis AI — selalu dibuat IF NOT EXISTS (aman untuk
    database yang sudah terisi; tidak pernah me-reset data)."""
    cur.execute(
        "CREATE TABLE IF NOT EXISTS insight_runs ("
        "  id INT AUTO_INCREMENT PRIMARY KEY,"
        "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,"
        "  payload JSON"
        ")")


def _init_db():
    """Muat schema.sql + seed.sql sekali saat database masih kosong.
    Aman dipanggil berulang: tabel dibuat IF NOT EXISTS, seed dicek dulu."""
    try:
        conn = pymysql.connect(
            host=os.getenv("DB_HOST", "localhost"),
            port=int(os.getenv("DB_PORT", "3306")),
            user=os.getenv("DB_USER", "root"),
            password=os.getenv("DB_PASSWORD", ""),
            database=os.getenv("DB_NAME", "smartcommerce"),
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
                        # pisahkan per statement (file kita tidak punya delimiter khusus)
                        for stmt in sql.split(";"):
                            stmt = stmt.strip()
                            if stmt:
                                cur.execute(stmt)
                print("[init] schema + seed dimuat")
            else:
                print("[init] database sudah terisi — lewati seed")
        conn.close()
    except Exception as e:
        print(f"[init] gagal inisialisasi DB (backend tetap jalan): {e}")


app = FastAPI(title="SmartCommerce AI", version="1.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    # init di thread terpisah supaya startup tidak terblokir oleh DB lambat
    def _start():
        _init_db()
        try:
            auth_router.ensure_users_table()
            auth_router.ensure_demo_user()
        except Exception as e:
            print(f"[auth] init gagal: {e}")
    threading.Thread(target=_start, daemon=True).start()


@app.get("/")
def root():
    return {"success": True, "data": {"app": "SmartCommerce AI", "status": "running"}}


@app.post("/seed-demo")
def seed_demo():
    """Muat sample_orders.csv untuk demo pada database kosong (public,
    sekali pakai — aman karena hanya INSERT order historis + recalc segmen)."""
    import csv
    from metrics import recalc_segments
    csv_path = "seed/sample_orders.csv"
    if not os.path.exists(csv_path):
        return {"success": False, "error": {"code": "NOT_FOUND",
                "message": "sample_orders.csv tidak ditemukan"}}
    rows = list(csv.DictReader(open(csv_path, encoding="utf-8")))
    grouped: dict[str, list[dict]] = {}
    for r in rows:
        ref = (r.get("order_ref") or "").strip()
        if ref:
            grouped.setdefault(ref, []).append(r)
    imported = 0
    with db() as conn:
        for ref, rrows in grouped.items():
            head = rrows[0]
            try:
                with conn.cursor() as cur:
                    cur.execute("SELECT id FROM customers WHERE id=%s",
                                (int(head["customer_id"]),))
                    if not cur.fetchone():
                        continue
                    merged: dict[int, int] = {}
                    for r in rrows:
                        merged[int(r["product_id"])] =                             merged.get(int(r["product_id"]), 0) + int(r["quantity"])
                    total = 0
                    items = []
                    for pid, qty in merged.items():
                        cur.execute("SELECT price FROM products WHERE id=%s", (pid,))
                        p = cur.fetchone()
                        if not p:
                            continue
                        total += p["price"] * qty
                        items.append((pid, qty, p["price"]))
                    cur.execute(
                        "INSERT INTO orders (customer_id, channel, status, total, created_at) "
                        "VALUES (%s,%s,%s,%s,%s)",
                        (int(head["customer_id"]), head.get("channel") or "manual",
                         head.get("status") or "completed", total,
                         head.get("created_at") or None))
                    oid = cur.lastrowid
                    for pid, qty, price in items:
                        cur.execute(
                            "INSERT INTO order_items (order_id, product_id, quantity, "
                            "unit_price) VALUES (%s,%s,%s,%s)", (oid, pid, qty, price))
                imported += 1
            except Exception:
                continue
        with conn.cursor() as cur:
            recalc_segments(cur)
    return {"success": True, "data": {"imported": imported}}


# router auth: login publik; /me memvalidasi token sendiri
app.include_router(auth_router.router, prefix="/api")
# semua router modul diproteksi get_current_user
_protected = [Depends(auth_router.get_current_user)]
app.include_router(customers.router, prefix="/api", dependencies=_protected)
app.include_router(products.router, prefix="/api", dependencies=_protected)
app.include_router(orders.router, prefix="/api", dependencies=_protected)
app.include_router(ai.router, prefix="/api", dependencies=_protected)
