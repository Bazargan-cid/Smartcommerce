"""Auth — register, login JWT, proteksi endpoint, scoping data per owner.

Urutan migrasi startup (aman untuk MySQL maupun MariaDB):
1. CREATE TABLE IF NOT EXISTS users (+ kolom store_name)
2. Buat akun demo bila users kosong dan DEMO_USER_* terisi
3. Tambah kolom owner_id (cek information_schema.columns dulu — ADD COLUMN IF
   NOT EXISTS not supported by MySQL) + index
4. Assign data lama (owner_id NULL) ke akun demo
5. UNIQUE per-owner: drop index UNIQUE lama (cari nama via
   information_schema.statistics), buat UNIQUE(owner_id, kolom)

Rate limit AI per user per hari (default 20) di _ai_rate_limit().
"Coba Demo" membuat akun guest baru per sesi; guest >24 jam dihapus saat startup.
"""
import os
import re
import secrets
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from helpers import db, ok, fail

router = APIRouter(tags=["auth"])

JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "12"))
AI_DAILY_LIMIT = int(os.getenv("AI_DAILY_LIMIT", "20"))

# rate limit login/register: 5 percobaan per email+IP per 5 menit (in-memory)
_LOGIN_ATTEMPTS: dict[str, list[float]] = defaultdict(list)
ATTEMPT_WINDOW = 300  # detik
ATTEMPT_MAX = 5

# rate limit AI: user_id -> {date, count} (in-memory, reset harian)
_AI_USAGE: dict[int, dict] = defaultdict(lambda: {"date": "", "count": 0})

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Tabel bisnis yang di-scope per owner
OWNER_TABLES = ["customers", "product_categories", "products", "orders", "campaigns"]
# UNIQUE lama (tabel, kolom) -> diganti UNIQUE(owner_id, kolom)
PER_OWNER_UNIQUE = [("customers", "email"), ("products", "sku"),
                    ("product_categories", "name")]


def _column_exists(cur, table: str, column: str) -> bool:
    cur.execute(
        "SELECT COUNT(*) AS n FROM information_schema.columns "
        "WHERE table_schema = DATABASE() AND table_name = %s AND column_name = %s",
        (table, column))
    return cur.fetchone()["n"] > 0


def _index_names(cur, table: str, column: str) -> list[str]:
    """Nama index yang menutup kolom (dari information_schema.statistics)."""
    cur.execute(
        "SELECT DISTINCT INDEX_NAME AS name FROM information_schema.statistics "
        "WHERE table_schema = DATABASE() AND table_name = %s AND COLUMN_NAME = %s",
        (table, column))
    return [r["name"] for r in cur.fetchall()]


def ensure_users_table():
    """1. CREATE TABLE IF NOT EXISTS users + kolom store_name (via _column_exists)."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "CREATE TABLE IF NOT EXISTS users ("
                "  id INT AUTO_INCREMENT PRIMARY KEY,"
                "  name VARCHAR(100) NOT NULL,"
                "  email VARCHAR(150) NOT NULL UNIQUE,"
                "  password_hash VARCHAR(255) NOT NULL,"
                "  role ENUM('owner','staff','guest') NOT NULL DEFAULT 'owner',"
                "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                ")")
            if not _column_exists(cur, "users", "store_name"):
                cur.execute("ALTER TABLE users ADD COLUMN store_name VARCHAR(100) "
                            "DEFAULT NULL AFTER name")
            # migrasi ENUM role: tambah 'guest' untuk tabel lama
            cur.execute(
                "SELECT COLUMN_TYPE AS ct FROM information_schema.columns "
                "WHERE table_schema = DATABASE() AND table_name = 'users' "
                "AND column_name = 'role'")
            row = cur.fetchone()
            if row and "guest" not in str(row.get("ct", "")):
                cur.execute("ALTER TABLE users MODIFY COLUMN role "
                            "ENUM('owner','staff','guest') NOT NULL DEFAULT 'owner'")


def ensure_demo_user():
    """2. Buat akun owner demo bila tabel users kosong dan DEMO_USER_* terisi.
    Dijalankan SEBELUM migrasi owner_id agar data lama punya pemilik."""
    email = os.getenv("DEMO_USER_EMAIL", "").strip().lower()
    password = os.getenv("DEMO_USER_PASSWORD", "").strip()
    name = os.getenv("DEMO_USER_NAME", "").strip() or "Owner"
    if not email or not password:
        return
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS n FROM users")
            if cur.fetchone()["n"] > 0:
                return
            hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt())
            cur.execute(
                "INSERT INTO users (name, email, password_hash, role, store_name) "
                "VALUES (%s, %s, %s, 'owner', 'Toko Demo Skincare')",
                (name, email, hashed.decode()))
            print(f"[auth] demo account created: {email}")


def ensure_owner_columns():
    """3-5. Kolom owner_id + index, assign data lama ke demo, UNIQUE per-owner.
    Semua cek lewat information_schema — kompatibel MySQL dan MariaDB."""
    with db() as conn:
        with conn.cursor() as cur:
            # 3. kolom owner_id + index
            for table in OWNER_TABLES + ["insight_runs"]:
                if not _column_exists(cur, table, "owner_id"):
                    cur.execute(f"ALTER TABLE `{table}` ADD COLUMN owner_id INT NULL")
                # index owner_id (cari yang sudah ada dulu)
                idx = f"idx_{table}_owner"
                existing = _index_names(cur, table, "owner_id")
                if idx not in existing and "owner_id" not in existing:
                    try:
                        cur.execute(f"CREATE INDEX `{idx}` ON `{table}` (owner_id)")
                    except Exception:
                        pass  # index may already exist under another name

            # 4. assign data lama (NULL) ke akun demo — sekali
            demo_email = os.getenv("DEMO_USER_EMAIL", "").strip().lower()
            if demo_email:
                cur.execute("SELECT id FROM users WHERE email = %s", (demo_email,))
                demo = cur.fetchone()
                if demo:
                    for table in OWNER_TABLES + ["insight_runs"]:
                        try:
                            cur.execute(
                                f"UPDATE `{table}` SET owner_id = %s WHERE owner_id IS NULL",
                                (demo["id"],))
                        except Exception:
                            pass

            # 5. UNIQUE per-owner: drop UNIQUE satu-kolom lama, buat composite
            for table, column in PER_OWNER_UNIQUE:
                for idx_name in _index_names(cur, table, column):
                    if idx_name == "PRIMARY":
                        continue
                    cur.execute(
                        "SELECT NON_UNIQUE AS nu FROM information_schema.statistics "
                        "WHERE table_schema = DATABASE() AND table_name = %s "
                        "AND INDEX_NAME = %s LIMIT 1", (table, idx_name))
                    row = cur.fetchone()
                    if row and row["nu"] == 0:
                        try:
                            cur.execute(f"ALTER TABLE `{table}` DROP INDEX `{idx_name}`")
                        except Exception:
                            pass
                comp = f"uq_{table}_{column}_owner"
                if comp not in _index_names(cur, table, column):
                    try:
                        cur.execute(
                            f"ALTER TABLE `{table}` ADD CONSTRAINT `{comp}` "
                            f"UNIQUE (`owner_id`, `{column}`)")
                    except Exception:
                        pass  # already exists / legacy duplicate data blocks it


def purge_old_guests():
    """Hapus akun guest berumur > 24 jam beserta datanya (dipanggil saat startup)."""
    try:
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id FROM users WHERE role = 'guest' "
                    "AND created_at < NOW() - INTERVAL 24 HOUR")
                guests = [r["id"] for r in cur.fetchall()]
                for gid in guests:
                    for table in ["campaign_contents", "campaigns", "order_items", "orders",
                                  "customer_segment_map", "customers", "products",
                                  "product_categories"]:
                        try:
                            cur.execute(f"DELETE FROM `{table}` WHERE owner_id = %s", (gid,))
                        except Exception:
                            pass
                    cur.execute("DELETE FROM users WHERE id = %s", (gid,))
                if guests:
                    print(f"[auth] {len(guests)} expired guest accounts removed")
    except Exception as e:
        print(f"[auth] guest purge failed: {e}")


class LoginIn(BaseModel):
    email: str
    password: str


class RegisterIn(BaseModel):
    name: str
    email: str
    password: str
    store_name: str = ""


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _make_token(user: dict) -> str:
    if not JWT_SECRET:
        raise HTTPException(500, detail=fail(
            "SERVER_CONFIG", "JWT_SECRET is not set on the server — login is unavailable"))
    payload = {
        "sub": str(user["id"]),
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def _check_rate_limit(email: str, ip: str) -> None:
    key = f"{email}|{ip}"
    now = time.time()
    attempts = [t for t in _LOGIN_ATTEMPTS[key] if now - t < ATTEMPT_WINDOW]
    if len(attempts) >= ATTEMPT_MAX:
        raise HTTPException(429, detail=fail(
            "TOO_MANY_ATTEMPTS",
            "Too many failed attempts — try again in 5 minutes"))
    _LOGIN_ATTEMPTS[key] = attempts


def _record_failed_attempt(email: str, ip: str) -> None:
    _LOGIN_ATTEMPTS[f"{email}|{ip}"].append(time.time())


def ai_rate_limit(user_id: int) -> None:
    """Batas pemakaian AI per user per hari — dipanggil endpoint AI (M4)."""
    today = datetime.now().date().isoformat()
    usage = _AI_USAGE[user_id]
    if usage["date"] != today:
        usage.update(date=today, count=0)
    if usage["count"] >= AI_DAILY_LIMIT:
        raise HTTPException(429, detail=fail(
            "AI_LIMIT_REACHED",
            f"Daily AI limit of {AI_DAILY_LIMIT} calls reached — try again tomorrow"))
    usage["count"] += 1


@router.post("/auth/login")
def login(body: LoginIn, request: Request):
    ip = request.client.host if request.client else "?"
    email = _normalize_email(body.email)
    _check_rate_limit(email, ip)
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, name, email, password_hash, role, store_name "
                        "FROM users WHERE email = %s", (email,))
            user = cur.fetchone()
    # failure message is always generic — never reveal which part was wrong
    if not user or not bcrypt.checkpw(body.password.encode(), user["password_hash"].encode()):
        _record_failed_attempt(email, ip)
        raise HTTPException(401, detail=fail("AUTH_FAILED", "Email or password is incorrect"))
    token = _make_token(user)
    return ok({"token": token,
               "user": {"id": user["id"], "name": user["name"],
                        "email": user["email"], "role": user["role"],
                        "store_name": user.get("store_name")}})


def _create_user(cur, name: str, email: str, password: str, role: str,
                 store_name: str) -> dict:
    hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt())
    cur.execute(
        "INSERT INTO users (name, email, password_hash, role, store_name) "
        "VALUES (%s, %s, %s, %s, %s)",
        (name.strip(), email, hashed.decode(), role, store_name))
    return {"id": cur.lastrowid, "name": name.strip(), "email": email,
            "role": role, "store_name": store_name}


@router.post("/auth/register")
def register(body: RegisterIn, request: Request):
    """Register a new account — auto-login. The new store starts EMPTY + a default category."""
    ip = request.client.host if request.client else "?"
    email = _normalize_email(body.email)
    _check_rate_limit(email, ip)
    if not EMAIL_RE.match(email):
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Invalid email format"))
    if len(body.password) < 8:
        raise HTTPException(400, detail=fail(
            "VALIDATION_ERROR", "Password must be at least 8 characters"))
    if not body.name.strip():
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Name is required"))
    store = body.store_name.strip() or f"{body.name.strip()}'s Store"
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE email = %s", (email,))
            if cur.fetchone():
                raise HTTPException(409, detail=fail(
                    "EMAIL_TAKEN", "Email already registered — sign in or use another email"))
            user = _create_user(cur, body.name, email, body.password, "owner", store)
            # default category so the product form is not stuck
            cur.execute(
                "INSERT INTO product_categories (name, description, owner_id) "
                "VALUES ('General', 'Default category', %s)", (user["id"],))
    token = _make_token(user)
    return ok({"token": token, "user": user})


@router.post("/auth/demo")
def demo_login(request: Request):
    """'Coba Demo' — buat akun GUEST baru per sesi (bukan akun bersama),
    otomatis diisi data contoh miliknya sendiri. Rate limit per IP."""
    ip = request.client.host if request.client else "?"
    _check_rate_limit(f"demo|{ip}", ip)
    email = f"guest-{secrets.token_hex(6)}@demo.local"
    password = secrets.token_hex(12)
    with db() as conn:
        with conn.cursor() as cur:
            user = _create_user(cur, "Demo Guest", email, password, "guest",
                                "Demo Guest Store")
            _seed_demo_for(cur, user["id"])
    token = _make_token(user)
    return ok({"token": token, "user": user,
               "note": "Guest account — data is removed after 24 hours"})


def _seed_demo_for(cur, owner: int):
    """Fill a demo store for the owner (used by demo guests)."""
    cur.execute("SELECT COUNT(*) AS n FROM products WHERE owner_id = %s", (owner,))
    if cur.fetchone()["n"] > 0:
        return
    for cname in ("Serum", "Cleanser", "General"):
        cur.execute(
            "INSERT INTO product_categories (name, description, owner_id) "
            "VALUES (%s, %s, %s)", (cname, f"{cname} category", owner))
    cur.execute("SELECT id FROM product_categories WHERE owner_id=%s AND name='Serum'",
                (owner,))
    cat_serum = cur.fetchone()["id"]
    cur.execute("SELECT id FROM product_categories WHERE owner_id=%s AND name='Cleanser'",
                (owner,))
    cat_cleanser = cur.fetchone()["id"]
    products = [
        ("Serum Vitamin C", cat_serum, 149000, 5),
        ("Serum Niacinamide", cat_serum, 94000, 31),
        ("Serum Hyaluronic", cat_serum, 99000, 40),
        ("Foam Cleanser Gentle", cat_cleanser, 90000, 18),
        ("Oil Cleanser", cat_cleanser, 95000, 12),
        ("Clay Mask", cat_cleanser, 89000, 25),
    ]
    for i, (name, cat, price, stock) in enumerate(products, 1):
        cur.execute(
            "INSERT INTO products (category_id, sku, name, description, price, "
            "stock, is_active, owner_id) VALUES (%s,%s,%s,%s,%s,%s,1,%s)",
            (cat, f"DEMO-{i:03d}", name, f"Product {name}", price, stock, owner))
    customers = [
        ("Siti Aminah", "siti@example.com", "shopee"),
        ("Budi Santoso", "budi@example.com", "tokopedia"),
        ("Dewi Lestari", "dewi@example.com", "lazada"),
        ("Agus Pratama", "agus@example.com", "manual"),
        ("Rina Wulandari", "rina@example.com", "shopee"),
    ]
    for name, email, channel in customers:
        cur.execute(
            "INSERT INTO customers (name, email, phone, channel, owner_id) "
            "VALUES (%s,%s,%s,%s,%s)",
            (name, email, f"0812{len(name) * 137711:09d}", channel, owner))
    cur.execute("SELECT id FROM customers WHERE owner_id=%s ORDER BY id", (owner,))
    cust_ids = [r["id"] for r in cur.fetchall()]
    cur.execute("SELECT id, price FROM products WHERE owner_id=%s ORDER BY id", (owner,))
    prod_rows = cur.fetchall()
    # 16 order historis
    order_specs = [
        (0, "shopee", 2, 0), (1, "tokopedia", 5, 1), (2, "lazada", 6, 2),
        (3, "shopee", 9, 1), (4, "tokopedia", 12, 3), (0, "lazada", 14, 4),
        (1, "manual", 16, 0), (2, "shopee", 19, 1), (3, "tokopedia", 21, 5),
        (4, "lazada", 23, 0), (0, "shopee", 25, 2), (1, "tokopedia", 26, 3),
        (2, "manual", 27, 1), (3, "shopee", 28, 4), (4, "lazada", 29, 0),
        (0, "tokopedia", 29, 2),
    ]
    from datetime import timedelta as _td
    now = datetime.now()
    for ci, ch, days_ago, pi in order_specs:
        total = prod_rows[pi]["price"] * 2
        cur.execute(
            "INSERT INTO orders (customer_id, channel, status, total, created_at, "
            "owner_id) VALUES (%s,%s,'completed',%s,%s,%s)",
            (cust_ids[ci], ch, total,
             (now - _td(days=days_ago)).strftime("%Y-%m-%d %H:%M:%S"), owner))
        oid = cur.lastrowid
        cur.execute(
            "INSERT INTO order_items (order_id, product_id, quantity, unit_price) "
            "VALUES (%s,%s,2,%s)", (oid, prod_rows[pi]["id"], prod_rows[pi]["price"]))
    from metrics import recalc_segments
    recalc_segments(cur, owner)


def get_current_user(request: Request) -> dict:
    """Dependency proteksi endpoint. Baca Authorization: Bearer <token>,
    validasi JWT HS256, kembalikan data user. Gagal -> 401 standar."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(401, detail=fail(
            "UNAUTHORIZED", "Login required — send an Authorization Bearer header"))
    token = auth[7:].strip()
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, detail=fail("UNAUTHORIZED", "Session expired — please sign in again"))
    except jwt.InvalidTokenError:
        raise HTTPException(401, detail=fail("UNAUTHORIZED", "Invalid token"))
    return {"id": int(payload["sub"]), "email": payload["email"],
            "name": payload["name"], "role": payload["role"]}


@router.get("/auth/me")
def me(user: dict = Depends(get_current_user)):
    """Data user + nama toko (untuk sapaan dashboard)."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT store_name FROM users WHERE id = %s", (user["id"],))
            row = cur.fetchone()
    user["store_name"] = (row or {}).get("store_name")
    return ok(user)
