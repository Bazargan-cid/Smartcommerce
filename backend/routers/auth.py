"""Auth — register, login JWT, proteksi semua endpoint API, scoping data per owner.

Tabel users dibuat IF NOT EXISTS saat startup (terpisah dari seed).
Akun demo dibuat bila tabel users kosong dan DEMO_USER_* terisi.
Semua router /api diproteksi get_current_user; hanya /auth/login dan
/auth/register yang publik. Data bisnis di-scope per owner lewat kolom owner_id.
"""
import os
import re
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

# rate limit login/register: 5 percobaan per email+IP per 5 menit (in-memory)
_LOGIN_ATTEMPTS: dict[str, list[float]] = defaultdict(list)
ATTEMPT_WINDOW = 300  # detik
ATTEMPT_MAX = 5

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Tabel bisnis yang di-scope per owner (data toko milik satu akun)
OWNER_TABLES = ["customers", "product_categories", "products", "orders", "campaigns"]


def ensure_users_table():
    """CREATE TABLE IF NOT EXISTS users (+ kolom name_toko) — selalu saat startup."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "CREATE TABLE IF NOT EXISTS users ("
                "  id INT AUTO_INCREMENT PRIMARY KEY,"
                "  name VARCHAR(100) NOT NULL,"
                "  email VARCHAR(150) NOT NULL UNIQUE,"
                "  password_hash VARCHAR(255) NOT NULL,"
                "  role ENUM('owner','staff') NOT NULL DEFAULT 'owner',"
                "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                ")")
            # kolom nama toko (migrasi aman untuk tabel yang sudah ada)
            cur.execute(
                "SELECT COUNT(*) AS n FROM information_schema.columns "
                "WHERE table_schema = DATABASE() AND table_name = 'users' "
                "AND column_name = 'name_toko'")
            if cur.fetchone()["n"] == 0:
                cur.execute("ALTER TABLE users ADD COLUMN name_toko VARCHAR(100) "
                            "DEFAULT NULL AFTER name")


def ensure_owner_columns():
    """Tambah kolom owner_id ke tabel bisnis (idempotent, tidak reset data).
    Data lama tanpa owner di-assign ke akun demo agar tetap terlihat."""
    with db() as conn:
        with conn.cursor() as cur:
            for table in OWNER_TABLES:
                cur.execute(
                    "SELECT COUNT(*) AS n FROM information_schema.columns "
                    f"WHERE table_schema = DATABASE() AND table_name = '{table}' "
                    "AND column_name = 'owner_id'")
                if cur.fetchone()["n"] == 0:
                    cur.execute(f"ALTER TABLE `{table}` ADD COLUMN owner_id INT NULL")
                    idx = f"idx_{table}_owner"
                    try:
                        cur.execute(
                            f"CREATE INDEX `{idx}` ON `{table}` (owner_id)")
                    except Exception:
                        pass  # index bisa sudah ada
            # assign data lama ke akun demo (sekali — hanya baris yang NULL)
            demo_email = os.getenv("DEMO_USER_EMAIL", "").strip().lower()
            if demo_email:
                cur.execute("SELECT id FROM users WHERE email = %s", (demo_email,))
                demo = cur.fetchone()
                if demo:
                    for table in OWNER_TABLES:
                        try:
                            cur.execute(
                                f"UPDATE `{table}` SET owner_id = %s "
                                "WHERE owner_id IS NULL", (demo["id"],))
                        except Exception:
                            pass
            # UNIQUE global menghalangi data sama milik owner berbeda — drop
            for tbl, col in (("product_categories", "name"), ("products", "sku"),
                             ("customers", "email")):
                try:
                    cur.execute(f"SHOW INDEX FROM `{tbl}` WHERE Key_name = '{col}'")
                    if cur.fetchone():
                        cur.execute(f"ALTER TABLE `{tbl}` DROP INDEX `{col}`")
                except Exception:
                    pass
            # insight_runs juga per-owner
            cur.execute(
                "SELECT COUNT(*) AS n FROM information_schema.columns "
                "WHERE table_schema = DATABASE() AND table_name = 'insight_runs' "
                "AND column_name = 'owner_id'")
            if cur.fetchone()["n"] == 0:
                cur.execute("ALTER TABLE insight_runs ADD COLUMN owner_id INT NULL")


def ensure_demo_user():
    """Buat satu akun owner bila tabel users kosong dan DEMO_USER_* terisi."""
    email = os.getenv("DEMO_USER_EMAIL", "").strip()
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
                "INSERT INTO users (name, email, password_hash, role, name_toko) "
                "VALUES (%s, %s, %s, 'owner', 'Toko Demo Skincare')",
                (name, email, hashed.decode()))
            print(f"[auth] akun demo dibuat: {email}")


class LoginIn(BaseModel):
    email: str
    password: str


class RegisterIn(BaseModel):
    name: str
    email: str
    password: str
    name_toko: str = ""


def _make_token(user: dict) -> str:
    if not JWT_SECRET:
        raise HTTPException(500, detail=fail(
            "SERVER_CONFIG", "JWT_SECRET belum diisi di server — login tidak tersedia"))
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
            "Terlalu banyak percobaan gagal — coba lagi dalam 5 menit"))
    _LOGIN_ATTEMPTS[key] = attempts


def _record_failed_attempt(email: str, ip: str) -> None:
    _LOGIN_ATTEMPTS[f"{email}|{ip}"].append(time.time())


@router.post("/auth/login")
def login(body: LoginIn, request: Request):
    ip = request.client.host if request.client else "?"
    _check_rate_limit(body.email.strip().lower(), ip)
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, name, email, password_hash, role, name_toko "
                        "FROM users WHERE email = %s", (body.email.strip().lower(),))
            user = cur.fetchone()
    # pesan gagal selalu generik — jangan bocorkan mana yang salah
    if not user or not bcrypt.checkpw(body.password.encode(), user["password_hash"].encode()):
        _record_failed_attempt(body.email.strip().lower(), ip)
        raise HTTPException(401, detail=fail("AUTH_FAILED", "Email atau password salah"))
    token = _make_token(user)
    return ok({"token": token,
               "user": {"id": user["id"], "name": user["name"],
                        "email": user["email"], "role": user["role"],
                        "name_toko": user.get("name_toko")}})


@router.post("/auth/register")
def register(body: RegisterIn, request: Request):
    """Daftar akun baru — langsung auto-login (balas token).
    Toko baru mulai KOSONG: tidak ada produk/pelanggan/order demo."""
    ip = request.client.host if request.client else "?"
    email = body.email.strip().lower()
    _check_rate_limit(email, ip)
    if not EMAIL_RE.match(email):
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Format email tidak valid"))
    if len(body.password) < 6:
        raise HTTPException(400, detail=fail(
            "VALIDATION_ERROR", "Password minimal 6 karakter"))
    if not body.name.strip():
        raise HTTPException(400, detail=fail("VALIDATION_ERROR", "Nama wajib diisi"))
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE email = %s", (email,))
            if cur.fetchone():
                raise HTTPException(409, detail=fail(
                    "EMAIL_TAKEN", "Email sudah terdaftar — masuk atau pakai email lain"))
            hashed = bcrypt.hashpw(body.password.encode(), bcrypt.gensalt())
            cur.execute(
                "INSERT INTO users (name, email, password_hash, role, name_toko) "
                "VALUES (%s, %s, %s, 'owner', %s)",
                (body.name.strip(), email, hashed.decode(),
                 body.name_toko.strip() or "Toko " + body.name.strip()))
            user = {"id": cur.lastrowid, "name": body.name.strip(),
                    "email": email, "role": "owner",
                    "name_toko": body.name_toko.strip() or "Toko " + body.name.strip()}
    token = _make_token(user)
    return ok({"token": token, "user": user})


def get_current_user(request: Request) -> dict:
    """Dependency proteksi endpoint. Baca Authorization: Bearer <token>,
    validasi JWT HS256, kembalikan data user. Gagal -> 401 standar."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(401, detail=fail(
            "UNAUTHORIZED", "Login diperlukan — kirim header Authorization Bearer"))
    token = auth[7:].strip()
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, detail=fail("UNAUTHORIZED", "Sesi berakhir — login ulang"))
    except jwt.InvalidTokenError:
        raise HTTPException(401, detail=fail("UNAUTHORIZED", "Token tidak valid"))
    return {"id": int(payload["sub"]), "email": payload["email"],
            "name": payload["name"], "role": payload["role"]}


@router.get("/auth/me")
def me(user: dict = Depends(get_current_user)):
    """Data user + nama toko (untuk sapaan dashboard)."""
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT name_toko FROM users WHERE id = %s", (user["id"],))
            row = cur.fetchone()
    user["name_toko"] = (row or {}).get("name_toko")
    return ok(user)
