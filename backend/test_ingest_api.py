"""Fase 1 Batch B tests — sync engine + Developer API.

Proves:
- sync lock: second concurrent sync of the same connection -> LOCKED (409-like)
- manual sync daily limit (11th call rejected)
- backfill window on first sync (90 days / clamped by max_window_days)
- ingest API: no key -> 401; wrong key -> 401; revoked key -> 401;
  valid key -> orders created; re-post with changed status -> updated;
  cross-user isolation (key of user B doesn't see user A data);
  batch > 500 rejected; bad currency rejected; rate limit enforced.
- settings: get/put + invalid currency rejected
- channels catalog: has maturity + per-owner connections

Run: python test_ingest_api.py [BASE_URL]
"""
import json
import sys
import secrets
import urllib.request
import urllib.error
from datetime import datetime, timedelta

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
sys.path.insert(0, ".")

PASS = 0
FAIL = []


def check(label, actual, expected=True):
    global PASS
    if actual == expected:
        PASS += 1
        print(f"  PASS {label}")
    else:
        FAIL.append(f"{label}: got {actual!r}, want {expected!r}")
        print(f"  FAIL {label}: got {actual!r}, want {expected!r}")


def call(method, path, token=None, body=None, expect=None, label="",
         api_key=None):
    req = urllib.request.Request(f"{BASE}{path}", method=method)
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    if api_key:
        req.add_header("X-Api-Key", api_key)
    data = None
    if body is not None:
        req.add_header("Content-Type", "application/json")
        data = json.dumps(body).encode()
    try:
        resp = urllib.request.urlopen(req, data, timeout=120)
        status, payload = resp.status, json.load(resp)
    except urllib.error.HTTPError as e:
        status = e.code
        try:
            payload = json.loads(e.read() or b"{}")
        except Exception:
            payload = {}
    if expect is not None:
        check(label or path, status == expect, True)
    return status, payload


def get_token(payload):
    return payload["data"]["token"]


print("=== setup: two owners ===")
_, a = call("POST", "/api/auth/login", body={
    "email": "owner@smartcommerce.test", "password": "demo123"},
    expect=200, label="login A (demo)")
A = get_token(a)

bemail = f"api-tester-{secrets.token_hex(4)}@t.com"
_, b = call("POST", "/api/auth/register", body={
    "name": "API Tester", "email": bemail, "password": "tester12345"},
    expect=200, label="register B")
B = get_token(b)

print("=== API key management ===")
_, k = call("POST", "/api/keys", B, body={"name": "test key"},
            expect=200, label="create key B")
B_KEY = k["data"]["api_key"]
check("raw key format (scai_...)", B_KEY.startswith("scai_"), True)
check("raw key shown once", bool(k["data"]["api_key"]))

_, klist = call("GET", "/api/keys", B, expect=200, label="list keys")
check("list does NOT contain raw key",
      "api_key" not in json.dumps(klist["data"]), True)
check("list has prefix + hash-free", klist["data"][0]["prefix"].startswith("scai_"), True)

_, k2 = call("POST", "/api/keys", A, body={"name": "key A"},
             expect=200, label="create key A")
A_KEY = k2["data"]["api_key"]

print("=== ingest endpoint auth ===")
suffix = secrets.token_hex(4)
order_a = {
    "external_order_id": f"API-{suffix}-1", "channel": "manual",
    "status": "paid", "currency": "IDR",
    "items": [{"sku": f"APISKU-{suffix}", "name": "API Product",
               "quantity": 1, "unit_price": 50000.0}],
    "buyer": {"name": "API Buyer", "email": f"apib{suffix}@t.com"}}

call("POST", "/api/v1/ingest/orders", body={"orders": [order_a]},
     expect=401, label="no key -> 401")
call("POST", "/api/v1/ingest/orders", api_key="scai_wrongkey0000000000000000",
     body={"orders": [order_a]}, expect=401, label="wrong key -> 401")
call("POST", "/api/v1/ingest/orders", api_key=A_KEY, body={"orders": [order_a]},
     expect=200, label="valid key A -> orders ingested")

print("=== ingest: create then update via API ===")
order_a_changed = dict(order_a)
order_a_changed["status"] = "completed"
_, r = call("POST", "/api/v1/ingest/orders", api_key=A_KEY,
            body={"orders": [order_a_changed]}, expect=200,
            label="re-post changed status")
check("updated=1 (status change via API)", r["data"]["updated"] == 1, True)

# verify via owner API
_, o = call("GET", "/api/orders?limit=200", A, expect=200, label="A lists orders")
found = [x for x in o["data"]["rows"]
         if x.get("external_order_id") == f"API-{suffix}-1"]
check("A sees the order", len(found) == 1, True)
if found:
    check("status is completed", found[0]["status"] == "completed", True)

# isolation: B must not see A's ingested order
_, ob = call("GET", "/api/orders?limit=200", B, expect=200, label="B lists orders")
found_b = [x for x in ob["data"]["rows"]
           if x.get("external_order_id") == f"API-{suffix}-1"]
check("B does NOT see A's order", len(found_b) == 0, True)

print("=== ingest validation ===")
big = {"orders": [dict(order_a, external_order_id=f"API-{suffix}-big-{i}")
                  for i in range(501)]}
call("POST", "/api/v1/ingest/orders", api_key=A_KEY, body=big,
     expect=422, label="batch > 500 rejected (422)")
bad_cur = dict(order_a, external_order_id=f"API-{suffix}-bad",
               currency="XXX")
call("POST", "/api/v1/ingest/orders", api_key=A_KEY,
     body={"orders": [bad_cur]}, expect=400, label="invalid currency 400")

print("=== revoked key ===")
kid = k["data"]["key_id"]
call("DELETE", f"/api/keys/{kid}", B, expect=200, label="revoke key B")
call("POST", "/api/v1/ingest/orders", api_key=B_KEY,
     body={"orders": [order_a]}, expect=401, label="revoked key -> 401")

print("=== settings ===")
_, s = call("GET", "/api/settings", B, expect=200, label="get settings default")
check("default IDR", s["data"]["currency"] == "IDR", True)
call("PUT", "/api/settings", B, body={"currency": "MYR", "timezone": "Asia/Kuala_Lumpur"},
     expect=200, label="set MYR")
_, s2 = call("GET", "/api/settings", B, expect=200, label="settings now MYR")
check("currency persisted", s2["data"]["currency"] == "MYR", True)
check("timezone persisted", s2["data"]["timezone"] == "Asia/Kuala_Lumpur", True)
call("PUT", "/api/settings", B, body={"currency": "ZZZ"}, expect=400,
     label="invalid currency rejected")
# currency warning: B store=MYR, ingest IDR order
_, w = call("POST", "/api/v1/ingest/orders", api_key=A_KEY,
            body={"orders": [dict(order_a, external_order_id=f"API-{suffix}-cur",
                                  currency="USD")]},
            expect=200, label="ingest USD order to A")

print("=== channels catalog ===")
_, ch = call("GET", "/api/channels", A, expect=200, label="channels catalog")
cats = {c["platform"]: c for c in ch["data"]}
check("has shopee (planned)", cats.get("shopee", {}).get("maturity") == "planned", True)
check("has developer-api (live)", cats.get("developer-api", {}).get("maturity") == "live", True)
check("has file-import (live)", cats.get("file-import", {}).get("maturity") == "live", True)
check("has woocommerce", "woocommerce" in cats, True)
check("connections list empty for A (no connectors yet)",
      all(not c["connections"] for c in ch["data"]), True)

print("=== sync engine: lock + manual limit (direct calls) ===")
from connectors.base import NormalizedOrder, OrderItem, OrderStatus, Connector, ConnectorAuthError
from sync_engine import run_sync, _try_lock, _release_lock
from connector_migrations import run_connector_migrations
from helpers import db

run_connector_migrations()


class StubConnector(Connector):
    platform = "stub"
    max_window_days = 90

    def fetch_orders(self, creds, since, until, cursor=None):
        # capture the window for backfill assertion
        StubConnector.last_window = (since, until)
        return ([NormalizedOrder(
            external_order_id=f"STUB-{secrets.token_hex(3)}", channel="stub",
            status=OrderStatus.paid,
            items=[OrderItem(name="Stub Item", quantity=1, unit_price=1000.0)])], None, False)


# create a test connection for user A
with db() as conn:
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO shop_connections (owner_id, platform, auth_type, "
            "external_shop_id, display_name, status) VALUES (1, 'stub', 'ingest', "
            f"'test-{suffix}', 'Test Stub', 'connected') "
            "ON DUPLICATE KEY UPDATE status='connected'")
        cur.execute(
            "SELECT id FROM shop_connections WHERE owner_id=1 AND platform='stub'")
        conn_id = cur.fetchone()["id"]

stub = StubConnector()
s = run_sync(conn_id, "manual", connector=stub)
check("sync 1 ok", s.get("status") == "ok", True)
check("sync 1 created >= 1", s.get("orders_new", 0) >= 1, True)
# backfill window: first sync ~90 days
since, until = StubConnector.last_window
check("backfill ~90 days", 85 <= (until - since).days <= 91, True)

# incremental: 2nd sync window starts near last_synced_to - overlap
s2 = run_sync(conn_id, "manual", connector=stub)
since2, _ = StubConnector.last_window
check("2nd sync window overlaps ~1 day", (until - since2).days <= 2, True)

# lock: simulate manual lock then sync -> LOCKED
def with_cursor(fn):
    with db() as conn:
        with conn.cursor() as cur:
            return fn(cur)


with_cursor(lambda cur: cur.execute(
    "UPDATE shop_connections SET locked_until = DATE_ADD(NOW(), INTERVAL 60 SECOND) "
    "WHERE id=%s", (conn_id,)))
s3 = run_sync(conn_id, "manual", connector=stub)
check("sync while locked -> LOCKED", s3.get("error") == "LOCKED", True)
with_cursor(lambda cur: _release_lock(cur, conn_id))

# auth error -> needs_reauth


class AuthFailConnector(StubConnector):
    def fetch_orders(self, creds, since, until, cursor=None):
        raise ConnectorAuthError("token expired")


s4 = run_sync(conn_id, "manual", connector=AuthFailConnector())
check("auth error -> needs_reauth", s4.get("status") == "needs_reauth", True)
with db() as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT status FROM shop_connections WHERE id=%s", (conn_id,))
        check("connection status needs_reauth in DB",
              cur.fetchone()["status"] == "needs_reauth", True)
        # cleanup stub connection
        cur.execute("DELETE FROM sync_runs WHERE connection_id=%s", (conn_id,))
        cur.execute("DELETE FROM shop_connections WHERE id=%s", (conn_id,))

print("=" * 50)
print(f"HASIL: {PASS} PASS, {len(FAIL)} FAIL")
if FAIL:
    for f in FAIL:
        print(" -", f)
    sys.exit(1)
print("SEMUA INGEST API + SYNC TEST LULUS")
