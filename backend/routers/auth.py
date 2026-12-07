"""Auth — login JWT + proteksi semua endpoint API.

Tabel users dibuat IF NOT EXISTS saat startup (terpisah dari seed).
Akun demo dibuat bila tabel users kosong dan DEMO_USER_* terisi.
Semua router /api diproteksi get_current_user; hanya /api/auth/login publik.
"""
import os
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

# rate limit login: 5 percobaan gagal per email+IP per 5 menit (in-memory)
_LOGIN_ATTEMPTS: dict[str, list[float]] = defaultdict(list)
ATTEMPT_WINDOW = 300  # detik
ATTEMPT_MAX = 5


def ensure_users_table():
    """CREATE TABLE IF NOT EXISTS users — selalu dijalankan saat startup."""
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
                "INSERT INTO users (name, email, password_hash, role) "
                "VALUES (%s, %s, %s, 'owner')",
                (name, email, hashed.decode()))
            print(f"[auth] akun demo dibuat: {email}")


class LoginIn(BaseModel):
    email: str
    password: str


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
            cur.execute("SELECT id, name, email, password_hash, role FROM users "
                        "WHERE email = %s", (body.email.strip().lower(),))
            user = cur.fetchone()
    # pesan gagal selalu generik — jangan bocorkan mana yang salah
    if not user or not bcrypt.checkpw(body.password.encode(), user["password_hash"].encode()):
        _record_failed_attempt(body.email.strip().lower(), ip)
        raise HTTPException(401, detail=fail("AUTH_FAILED", "Email atau password salah"))
    token = _make_token(user)
    return ok({"token": token,
               "user": {"id": user["id"], "name": user["name"],
                        "email": user["email"], "role": user["role"]}})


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
    return ok(user)


