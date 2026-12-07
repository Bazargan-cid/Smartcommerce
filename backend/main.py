"""SmartCommerce AI — backend FastAPI.

Modul: customers (M1), products (M2), orders+analytics (M3), AI engine (M4).
Semua angka dihitung SQL; AI hanya menjelaskan dan merekomendasikan.
Saat start di environment baru (mis. Railway), schema + seed dimuat otomatis.
"""
import os
import threading

import pymysql
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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
    threading.Thread(target=_init_db, daemon=True).start()


@app.get("/")
def root():
    return {"success": True, "data": {"app": "SmartCommerce AI", "status": "running"}}


app.include_router(customers.router, prefix="/api")
app.include_router(products.router, prefix="/api")
app.include_router(orders.router, prefix="/api")
app.include_router(ai.router, prefix="/api")
