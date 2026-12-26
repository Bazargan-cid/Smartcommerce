"""Developer API + settings + channels router.

- API keys: created via owner-auth, shown ONCE (raw), stored as SHA-256 hash,
  revoked by id. Auth via X-Api-Key header (no JWT — for external systems).
- POST /api/v1/ingest/orders: universal push endpoint (Zapier/Make/n8n/scripts):
  batch max 500 NormalizedOrder, idempotent via external_order_id, per-key
  rate limit 60 req/min, per-row result summary.
- GET/PUT /api/settings: store currency (ISO 4217) + timezone.
- GET /api/channels: connector catalog (maturity) + this owner's connections.
"""
import hashlib
import json
import secrets
import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from helpers import db, ok, fail
from connectors import catalog, get_connector_meta
from connectors.base import NormalizedOrder, OrderStatus
from connector_migrations import run_connector_migrations
from creds import CredentialsNotConfigured
from ingest import ingest_orders
from routers.auth import get_current_user

import os

router = APIRouter(tags=["ingest"])

# rate limit: key_id -> window bucket
_RATE: dict[int, list[float]] = defaultdict(list)
RATE_LIMIT = 60          # requests
RATE_WINDOW = 60         # per 60 seconds
BATCH_MAX = 500

VALID_CURRENCIES = {"IDR", "MYR", "SGD", "USD", "EUR", "GBP", "AUD", "JPY",
                    "CNY", "THB", "VND", "PHP", "KRW", "INR", "BRL", "CAD", "CHF"}


# ---------------------------------------------------------------------------
# API key management (owner-auth)
# ---------------------------------------------------------------------------

class ApiKeyIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


@router.post("/keys")
def create_key(body: ApiKeyIn, user: dict = Depends(get_current_user)):
    """Create a Developer API key. The raw key is shown ONCE — store it."""
    run_connector_migrations()
    raw = f"scai_{secrets.token_hex(24)}"
    key_hash = hashlib.sha256(raw.encode()).hexdigest()
    prefix = raw[:10]
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO api_keys (owner_id, name, prefix, key_hash) "
                "VALUES (%s,%s,%s,%s)",
                (user["id"], body.name.strip(), prefix, key_hash))
            key_id = cur.lastrowid
    return ok({"key_id": key_id, "name": body.name.strip(),
               "prefix": prefix, "api_key": raw,
               "note": "Save this key now — it will not be shown again"})


@router.get("/keys")
def list_keys(user: dict = Depends(get_current_user)):
    run_connector_migrations()
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, name, prefix, last_used_at, revoked_at, created_at "
                "FROM api_keys WHERE owner_id = %s ORDER BY id DESC", (user["id"],))
            rows = cur.fetchall()
    return ok(rows)


@router.delete("/keys/{key_id}")
def revoke_key(key_id: int, user: dict = Depends(get_current_user)):
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE api_keys SET revoked_at = NOW() "
                "WHERE id = %s AND owner_id = %s AND revoked_at IS NULL",
                (key_id, user["id"]))
            if cur.rowcount == 0:
                raise HTTPException(404, detail=fail("NOT_FOUND", "Key not found"))
    return ok({"revoked": key_id})


# ---------------------------------------------------------------------------
# Key auth dependency (for the ingest endpoint)
# ---------------------------------------------------------------------------

def _key_auth(request: Request) -> int:
    """Validate X-Api-Key -> owner_id. 401 on missing/invalid/revoked key."""
    raw = request.headers.get("X-Api-Key", "")
    if not raw:
        raise HTTPException(401, detail=fail("UNAUTHORIZED", "X-Api-Key header required"))
    key_hash = hashlib.sha256(raw.encode()).hexdigest()
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, owner_id, revoked_at FROM api_keys WHERE key_hash = %s",
                (key_hash,))
            row = cur.fetchone()
    if not row or row["revoked_at"]:
        raise HTTPException(401, detail=fail("UNAUTHORIZED", "Invalid or revoked API key"))
    # rate limit per key
    now = time.time()
    bucket = [t for t in _RATE[row["id"]] if now - t < RATE_WINDOW]
    if len(bucket) >= RATE_LIMIT:
        raise HTTPException(429, detail=fail(
            "RATE_LIMITED", f"Rate limit {RATE_LIMIT} req/{RATE_WINDOW}s exceeded"))
    bucket.append(now)
    _RATE[row["id"]] = bucket
    # update last_used_at (async-ish, non-blocking failure)
    try:
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE api_keys SET last_used_at = NOW() WHERE id = %s",
                    (row["id"],))
    except Exception:
        pass
    return row["owner_id"]


# ---------------------------------------------------------------------------
# Universal ingest endpoint
# ---------------------------------------------------------------------------

class IngestBatch(BaseModel):
    orders: list[NormalizedOrder] = Field(min_length=1, max_length=BATCH_MAX)


@router.post("/v1/ingest/orders")
def ingest_orders_endpoint(batch: IngestBatch, request: Request):
    """Push orders from ANY system. Auth via X-Api-Key (not JWT).

    Example:
      curl -X POST {BASE}/api/v1/ingest/orders \\
        -H "X-Api-Key: scai_..." -H "Content-Type: application/json" \\
        -d '{"orders":[{"external_order_id":"ORD-1","channel":"manual",
        "status":"paid","items":[{"name":"Serum","quantity":1,
        "unit_price":89000}]}]}'

    Re-posting the same external_order_id with a changed status UPDATES the
    order (idempotent + status propagation).
    """
    owner = _key_auth(request)
    # validate channel length + currency codes cheaply
    for i, o in enumerate(batch.orders):
        if o.currency and o.currency.upper() not in VALID_CURRENCIES:
            raise HTTPException(400, detail=fail(
                "VALIDATION_ERROR",
                f"orders[{i}].currency '{o.currency}' is not a supported ISO code"))
    summary = ingest_orders(owner, batch.orders, trigger="api")
    # per-row detail
    rows_detail = []
    for o in batch.orders:
        rows_detail.append({"external_order_id": o.external_order_id,
                            "status": o.status.value})
    return ok({
        "received": len(batch.orders),
        "created": summary["created"],
        "updated": summary["updated"],
        "skipped": summary["skipped"],
        "errors": summary["errors"],
        "warnings": summary["warnings"],
    })


# ---------------------------------------------------------------------------
# Store settings
# ---------------------------------------------------------------------------

class SettingsIn(BaseModel):
    currency: str = "IDR"
    timezone: str = "Asia/Jakarta"


@router.get("/settings")
def get_settings(user: dict = Depends(get_current_user)):
    run_connector_migrations()
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT currency, timezone FROM store_settings WHERE owner_id = %s",
                (user["id"],))
            row = cur.fetchone()
    if not row:
        return ok({"currency": "IDR", "timezone": "Asia/Jakarta"})
    return ok(row)


@router.put("/settings")
def put_settings(body: SettingsIn, user: dict = Depends(get_current_user)):
    run_connector_migrations()
    cur_code = body.currency.upper().strip()
    if cur_code not in VALID_CURRENCIES:
        raise HTTPException(400, detail=fail(
            "VALIDATION_ERROR", f"Currency '{cur_code}' is not supported"))
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO store_settings (owner_id, currency, timezone) "
                "VALUES (%s,%s,%s) ON DUPLICATE KEY UPDATE "
                "currency=VALUES(currency), timezone=VALUES(timezone)",
                (user["id"], cur_code, body.timezone.strip()))
    return ok({"currency": cur_code, "timezone": body.timezone.strip()})


# ---------------------------------------------------------------------------
# Channels catalog + this owner's connections
# ---------------------------------------------------------------------------

@router.get("/channels")
def channels(user: dict = Depends(get_current_user)):
    run_connector_migrations()
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, platform, display_name, status, last_sync_at, "
                "last_success_at, last_error, locked_until, created_at "
                "FROM shop_connections WHERE owner_id = %s ORDER BY id DESC",
                (user["id"],))
            conns = cur.fetchall()
    conn_by_platform: dict[str, list] = defaultdict(list)
    for c in conns:
        conn_by_platform[c["platform"]].append(c)
    out = []
    for meta in catalog():
        entry = dict(meta)
        entry["connections"] = [
            {k: (str(v) if v is not None else None)
             for k, v in c.items() if k != "platform"}
            for c in conn_by_platform.get(meta["platform"], [])]
        out.append(entry)
    return ok(out)


@router.get("/sync-runs")
def sync_runs(connection_id: int | None = None,
              user: dict = Depends(get_current_user)):
    run_connector_migrations()
    where, args = "owner_id = %s", [user["id"]]
    if connection_id:
        where += " AND connection_id = %s"
        args.append(connection_id)
    with db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT id, connection_id, sync_trigger, started_at, finished_at, "
                f"status, orders_new, orders_updated, orders_skipped, warnings, "
                f"error_text FROM sync_runs WHERE {where} "
                f"ORDER BY id DESC LIMIT 50", args)
            rows = cur.fetchall()
    return ok(rows)
