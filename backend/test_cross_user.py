#!/usr/bin/env python
"""Uji silang user — bukti isolasi data antar akun (wajib lulus sebelum frontend).

Menjalankan skenario:
  user A (demo) punya data; user B (register baru) mulai kosong.
  B tidak boleh melihat/mengubah/menghapus data A lewat per-id, analytics,
  segmen, insights, campaigns. Order B tidak bisa pakai produk/pelanggan A.
"""
import json
import sys
import urllib.request
import urllib.error

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"

PASS, FAIL = 0, []


def call(method, path, token=None, body=None, expect=None, label=""):
    global PASS
    req = urllib.request.Request(f"{BASE}{path}", method=method)
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    data = None
    if body is not None:
        req.add_header("Content-Type", "application/json")
        data = json.dumps(body).encode()
    try:
        resp = urllib.request.urlopen(req, data, timeout=120)
        status = resp.status
        payload = json.load(resp)
    except urllib.error.HTTPError as e:
        status = e.code
        payload = json.loads(e.read() or b"{}")
    ok_check = True
    if expect is not None:
        ok_check = status == expect
    if ok_check:
        PASS += 1
        print(f"  PASS {label or path} [{status}]")
    else:
        FAIL.append(f"{label or path}: dapat {status}, harap {expect}")
        print(f"  FAIL {label or path}: dapat {status}, harap {expect}")
    return status, payload


def get_token(payload):
    return payload["data"]["token"]


print("=== Setup: login demo (A) + register baru (B) ===")
_, a = call("POST", "/api/auth/login", body={
    "email": "owner@smartcommerce.test", "password": "demo123"},
    expect=200, label="login demo A")
A = get_token(a)

import secrets
bemail = f"tester-{secrets.token_hex(4)}@cross.test"
_, b = call("POST", "/api/auth/register", body={
    "name": "Tester B", "email": bemail, "password": "tester12345",
    "store_name": "Toko B"}, expect=200, label="register B")
B = get_token(b)

print("\n=== 1. Daftar: B kosong, A berisi ===")
_, r = call("GET", "/api/customers?limit=5", B, expect=200, label="B list customers")
assert_fail = []
if r["data"]["meta"]["total"] != 0:
    FAIL.append(f"B customers total != 0: {r['data']['meta']['total']}")
else:
    PASS += 1; print("  PASS B customers = 0")

_, r = call("GET", "/api/products?limit=5", B, expect=200, label="B list products")
if r["data"]["meta"]["total"] == 0:
    PASS += 1; print("  PASS B products = 0")
else:
    FAIL.append(f"B products != 0: {r['data']['meta']['total']}")

_, r = call("GET", "/api/products?limit=5", A, expect=200, label="A list products")
if r["data"]["meta"]["total"] > 0:
    PASS += 1; print(f"  PASS A products = {r['data']['meta']['total']} (berisi)")
    A_PRODUCT_ID = r["data"]["rows"][0]["id"]
else:
    FAIL.append("A products kosong — data demo hilang!")
    A_PRODUCT_ID = None

_, r = call("GET", "/api/customers?limit=5", A, expect=200, label="A list customers")
if r["data"]["meta"]["total"] > 0:
    A_CUSTOMER_ID = r["data"]["rows"][0]["id"]
    PASS += 1; print(f"  PASS A customers = {r['data']['meta']['total']}")
else:
    FAIL.append("A customers kosong")
    A_CUSTOMER_ID = None

print("\n=== 2. Per-id: B akses data A -> 404 ===")
if A_PRODUCT_ID:
    call("GET", f"/api/products/{A_PRODUCT_ID}", B, expect=404,
         label="B GET product milik A")
    call("GET", f"/api/products/{A_PRODUCT_ID}/availability", B, expect=404,
         label="B availability product A")
    call("PATCH", f"/api/products/{A_PRODUCT_ID}/stock", B, body={"delta": -1},
         expect=404, label="B PATCH stock product A")
    call("PATCH", f"/api/products/{A_PRODUCT_ID}", B,
         body={"name": "hack", "price": 1, "stock": 1}, expect=404,
         label="B PATCH product A")
    call("DELETE", f"/api/products/{A_PRODUCT_ID}", B, expect=404,
         label="B DELETE product A")
if A_CUSTOMER_ID:
    call("GET", f"/api/customers/{A_CUSTOMER_ID}", B, expect=404,
         label="B GET customer A")
    call("PATCH", f"/api/customers/{A_CUSTOMER_ID}", B, body={"name": "hack"},
         expect=404, label="B PATCH customer A")
    call("DELETE", f"/api/customers/{A_CUSTOMER_ID}", B, expect=404,
         label="B DELETE customer A")
    call("GET", f"/api/customers/{A_CUSTOMER_ID}/orders", B, expect=404,
         label="B GET orders customer A")

print("\n=== 3. Order B tidak bisa pakai produk/pelanggan A ===")
if A_PRODUCT_ID:
    call("POST", "/api/orders", B, body={
        "customer_id": 1, "channel": "shopee",
        "items": [{"product_id": A_PRODUCT_ID, "quantity": 1}]},
        expect=404, label="B order pakai product A")

print("\n=== 4. Analytics & insights B = nol ===")
_, r = call("GET", "/api/analytics/summary?days=30", B, expect=200, label="B summary")
if r["data"]["revenue"] == 0 and r["data"]["orders_count"] == 0:
    PASS += 1; print("  PASS B revenue & orders = 0")
else:
    FAIL.append(f"B summary bocor: {r['data']['revenue']}/{r['data']['orders_count']}")
_, r = call("GET", "/api/analytics/metrics", B, expect=200, label="B metrics")
if r["data"]["revenue_total"] == 0:
    PASS += 1; print("  PASS B metrics revenue_total = 0")
else:
    FAIL.append("B metrics bocor")

print("\n=== 5. Segmen & campaigns ===")
_, r = call("GET", "/api/segments", B, expect=200, label="B segments")
total_seg = sum(s["customers_count"] for s in r["data"])
if total_seg == 0:
    PASS += 1; print("  PASS B segment count = 0")
else:
    FAIL.append(f"B segment count bocor: {total_seg}")
_, r = call("GET", "/api/campaigns", B, expect=200, label="B campaigns")
if len(r["data"]) == 0:
    PASS += 1; print("  PASS B campaigns = 0")
else:
    FAIL.append(f"B campaigns bocor: {len(r['data'])}")

print("\n=== 6. Kategori Umum otomatis untuk B ===")
_, r = call("GET", "/api/categories", B, expect=200, label="B categories")
names = [c["name"] for c in r["data"]]
if "General" in names:
    PASS += 1; print("  PASS default category exists for B")
else:
    FAIL.append(f"default category missing: {names}")

print("\n=== 7. Register validasi ===")
call("POST", "/api/auth/register", body={
    "name": "X", "email": "x@x.com", "password": "short"},
    expect=400, label="password < 8 ditolak")
call("POST", "/api/auth/register", body={
    "name": "X", "email": "bukan-email", "password": "longenough1"},
    expect=400, label="email invalid ditolak")
call("POST", "/api/auth/register", body={
    "name": "X", "email": bemail, "password": "longenough1"},
    expect=409, label="email duplikat 409")

print("\n" + "=" * 50)
print(f"HASIL: {PASS} PASS, {len(FAIL)} FAIL")
if FAIL:
    print("GAGAL:")
    for f in FAIL:
        print(" -", f)
    sys.exit(1)
print("SEMUA LULUS — isolasi data antar user terbukti.")
