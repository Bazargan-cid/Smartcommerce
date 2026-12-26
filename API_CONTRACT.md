# API Contract — SmartCommerce AI

Kontrak endpoint antar modul. Ditetapkan di Bagian 0: **nama endpoint dan bentuk JSON tetap** untuk semua modul. Perubahan harus diberitahukan ke grup.

Konvensi umum:

- Base URL: `http://localhost:8000/api` (satu backend FastAPI untuk semua modul).
- Semua response dibungkus standar sukses / error:

```json
// sukses
{ "success": true, "data": { } }

// error
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "..." } }
```

- Timestamp format ISO 8601 (`"2026-12-08T09:30:00Z"`).
- Uang dalam angka desimal biasa (bukan string), contoh `149000.00`.

---

## Auth — register + login (multi-user, data per-owner)

### `POST /api/auth/register` — publik

```json
// request
{ "name": "Putri", "email": "putri@toko.com", "password": "rahasia123", "name_toko": "Toko Hijab Putri" }
// response — auto-login
{ "success": true, "data": { "token": "eyJ...", "user": { "id": 3, "name": "Putri", "email": "putri@toko.com", "role": "owner", "name_toko": "Toko Hijab Putri" } } }
```

Validasi: email format, password min 6 karakter. Email terpakai → 409 `EMAIL_TAKEN`.
Toko baru **mulai kosong** — semua data bisnis di-scope `owner_id`.

### `POST /api/auth/login` — publik
Pesan gagal generik; 5 percobaan gagal / 5 menit → 429.

### `GET /api/auth/me`
Data user + `name_toko` (untuk sapaan dashboard).

### `POST /api/seed-demo` — butuh login
Muat data contoh (6 produk, 5 pelanggan, 16 order) **hanya untuk toko milik pemanggil**.

**Scoping:** semua endpoint customers/products/orders/analytics/insights/campaigns
hanya membaca/menulis data milik user login (`owner_id`). User A tidak bisa melihat
data user B.

## Marketplace Import (per-owner)

Three-step flow for importing real Shopee/Tokopedia/Lazada seller-center reports:

| Endpoint | Method | Fungsi |
|---|---|---|
| `/api/imports/preview` | POST (file) | detect encoding/delimiter/header, guess channel + column mapping, 5 sample rows |
| `/api/imports/dry-run` | POST (file + `body` Form JSON `{channel, mapping}`) | validate whole file — nothing written; returns valid/skipped/errors + new products/customers count |
| `/api/imports/confirm` | POST (file + `body` Form JSON) | commit; dedup by `external_order_id`; segments recalculated; mapping saved |
| `/api/imports/mappings/{channel}` | GET/PUT | last saved column mapping per owner+channel |
| `/api/imports/errors.csv?token=` | GET | download dry-run/confirm error rows as CSV |

Rules: statuses normalized (Shopee/Tokopedia/Lazada → pending/paid/shipped/completed/cancelled);
products matched by SKU then name (new ones created); customers by email → phone → name;
re-importing the same file adds zero duplicates; historical orders never reduce stock;
max 5 MB / 20,000 rows.

Legacy `POST /api/orders/import` (sample_orders.csv format) tetap berfungsi.

## Channels & Developer API (Fase 1)

| Endpoint | Method | Auth | Fungsi |
|---|---|---|---|
| `/api/keys` | POST | JWT | create API key (raw shown once, stored as SHA-256) |
| `/api/keys` | GET | JWT | list keys (prefix only, never raw) |
| `/api/keys/{id}` | DELETE | JWT | revoke key |
| `/api/v1/ingest/orders` | POST | X-Api-Key | universal order push (batch ≤500, idempotent via external_order_id, status changes update existing orders, rate 60/min/key) |
| `/api/settings` | GET/PUT | JWT | store currency (ISO 4217) + timezone |
| `/api/channels` | GET | JWT | connector catalog + maturity + this owner's connections |
| `/api/sync-runs` | GET | JWT | sync history (last 50) |

Ingest body = `{"orders": [NormalizedOrder...]}` — NormalizedOrder:
external_order_id, channel, status (pending|paid|shipped|completed|cancelled),
raw_status?, currency?, items[{sku?,name,quantity,unit_price?,discount?}],
shipping_fee?, discount_total?, total_paid?, buyer{external_id?,name?,email?,phone?}.

Sync engine: backfill 90 hari (clamped max_window_days), inkremental dengan
overlap 1 hari, lock anti-sync-ganda, retry backoff, auth-error -> needs_reauth.

## Member 1 — Customers

### `GET /customers?q=<search>&page=1&limit=20`

```json
{
  "success": true,
  "data": {
    "rows": [
      {
        "id": 1, "name": "Siti Aminah", "email": "siti@example.com",
        "phone": "081234567890", "channel": "shopee", "created_at": "2026-11-02T10:00:00Z",
        "orders_count": 6, "total_spent": 1240000.00, "segments": ["aktif"]
      }
    ],
    "meta": { "page": 1, "limit": 20, "total": 50 }
  }
}
```

Diurutkan `total_spent DESC, id DESC` (pelanggan belanja terbesar dulu, terbaru duluan di antara yang sama).

### `GET /customers/{id}`

```json
{
  "success": true,
  "data": {
    "id": 1, "name": "Siti Aminah", "email": "siti@example.com",
    "phone": "081234567890", "address": "Jl. Melati 10, Bandung", "channel": "shopee",
    "segments": [{ "id": 2, "name": "aktif" }],
    "created_at": "2026-11-02T10:00:00Z"
  }
}
```

### `POST /customers` / `PATCH /customers/{id}` / `DELETE /customers/{id}`

Create (semua wajib): `{ "name", "email", "phone?", "address?", "channel?" }`.
PATCH: sebagian field — hanya yang dikirim berubah. Field yang dikirim kosong
(`""`/`null`) di-set NULL, jadi phone/address **bisa dikosongkan**; field yang
tidak dikirim tidak disentuh.
Email duplikat → 409 `DUPLICATE_EMAIL`. Hapus pelanggan yang punya order →
409 `HAS_ORDERS`. Return objek customer sama seperti `GET /customers/{id}`.

### `GET /customers/{id}/orders` — dipakai M4 (404 bila pelanggan tidak ada)

```json
{
  "success": true,
  "data": [
    {
      "id": 12, "status": "completed", "channel": "shopee", "total": 258000.00,
      "created_at": "2026-12-01T14:20:00Z",
      "items": [
        { "product_id": 3, "product_name": "Serum Vitamin C", "quantity": 1, "unit_price": 149000.00 }
      ]
    }
  ]
}
```

### `GET /segments/{id}/customers` — dipakai M4

```json
{
  "success": true,
  "data": {
    "segment": { "id": 2, "name": "aktif" },
    "customers": [
      { "id": 1, "name": "Siti Aminah", "email": "siti@example.com", "orders_count": 6, "total_spent": 1240000.00 }
    ]
  }
}
```

### `POST /segments/recalculate` — jalankan alur 4 (segmentasi ulang)

Response: `{ "data": { "assigned": { "VIP": 5, "aktif": 20, "tidak_aktif": 15, "baru": 10 } } }`

### `POST /customers/import` — CSV

`multipart/form-data`, field `file`. Response: `{ "data": { "imported": 18, "failed": 2, "errors": [{ "row": 5, "message": "email tidak valid" }] } }`

---

## Member 2 — Products

### `GET /products?q=<search>&category_id=<id>&page=1&limit=20`

```json
{
  "success": true,
  "data": [
    {
      "id": 3, "sku": "SKN-SER-001", "name": "Serum Vitamin C",
      "category": { "id": 1, "name": "Serum" },
      "price": 149000.00, "stock": 42, "is_active": true
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 30 }
}
```

### `GET /products/{id}`

Sama seperti item di atas, ditambah `description`, `created_at`.

### `GET /products/{id}/availability` — dipakai M3, M4

```json
{ "success": true, "data": { "product_id": 3, "available": true, "stock": 42 } }
```

### `PATCH /products/{id}/stock` — dipakai M3 (kurangi/kembalikan stok)

```json
// request
{ "delta": -2 }
// response — delta negatif = kurangi, positif = tambah
{ "success": true, "data": { "product_id": 3, "stock": 40 } }
```

Stok tidak boleh negatif; jika `delta` membuat stok < 0 → `error.code = "INSUFFICIENT_STOCK"`.

### `POST /products` / `PATCH /products/{id}` / `DELETE /products/{id}`

Body (create/update): `{ "sku?", "name", "category_id?", "description?", "price", "stock?", "is_active?" }`

### `POST /products/import` — CSV

Sama pola dengan `/customers/import`.

### Kategori: `GET /categories`, `POST /categories`, `PATCH /categories/{id}`, `DELETE /categories/{id}`

Body: `{ "name", "description?" }`. Response: `{ "id", "name", "description" }`.

---

## Member 3 — Orders & Analytics

### `POST /orders` — dipakai Frontend M3

Total **dihitung backend** dari harga di `products`; harga dari request tidak dipercaya. Stok dicek dulu, dikurangi setelahnya. Order + item **satu transaksi**.

```json
// request
{
  "customer_id": 1,
  "channel": "shopee",
  "items": [
    { "product_id": 3, "quantity": 1 },
    { "product_id": 7, "quantity": 2 }
  ]
}
// response — status awal selalu pending
{
  "success": true,
  "data": {
    "id": 101, "customer_id": 1, "channel": "shopee", "status": "pending",
    "total": 258000.00,
    "items": [
      { "product_id": 3, "product_name": "Serum Vitamin C", "quantity": 1, "unit_price": 149000.00 },
      { "product_id": 7, "product_name": "Sunscreen SPF 50", "quantity": 2, "unit_price": 54500.00 }
    ],
    "created_at": "2026-12-08T09:30:00Z"
  }
}
```

### `PATCH /orders/{id}/status`

```json
// request
{ "status": "paid" }
// transisi valid: pending→paid→shipped→completed; pending/paid/shipped→cancelled
// cancelled = stok dikembalikan lewat PATCH /products/{id}/stock (M2)
```

### `GET /orders?status=&channel=&customer_id=&page=&limit=`

Item sama seperti response `POST /orders` (array).

### `GET /analytics/summary` — dipakai M4

```json
{
  "success": true,
  "data": {
    "revenue": 15400000.00,          // hanya order completed
    "orders_count": 120,
    "customers_count": 50,
    "products_count": 30,
    "period": { "from": "2026-11-08", "to": "2026-12-08" }
  }
}
```

### `GET /analytics/top-products?limit=5&days=30` — dipakai M4

```json
{
  "success": true,
  "data": [
    { "product_id": 3, "product_name": "Serum Vitamin C", "sold": 58, "revenue": 8642000.00 }
  ]
}
```

### `GET /analytics/metrics` — dipakai M4 (deteksi gap)

```json
{
  "success": true,
  "data": {
    "revenue_current_30d": 5200000.00,
    "revenue_previous_30d": 6100000.00,
    "repeat_purchase_rate": 0.34,          // pelanggan dengan >1 order / total pelanggan
    "cancelled_rate_30d": 0.08,            // order cancelled / total order 30 hari
    "avg_order_value": 128000.00,
    "dead_stock": [                        // ada stok, tidak laku 30 hari
      { "product_id": 14, "product_name": "Clay Mask", "stock": 25 }
    ],
    "best_sellers_low_stock": [
      { "product_id": 3, "product_name": "Serum Vitamin C", "sold_30d": 58, "stock": 3 }
    ],
    "inactive_customers_90d": 15,
    "top_customer_concentration": 0.28     // pendapatan dari 10% pelanggan teratas
  }
}
```

---

## Member 4 — AI Engine

### `POST /insights/analyze` — alur 0 (analisis gap)

Backend menjalankan aturan gap dari data nyata (SQL), lalu hasilnya dikirim ke AI untuk penjelasan & rekomendasi. AI **tidak menghitung angka**.

```json
// request (opsional, default 30 hari)
{ "days": 30 }
// response
{
  "success": true,
  "data": {
    "generated_at": "2026-12-08T09:00:00Z",
    "gaps": [
      {
        "id": "dead_stock_14",
        "type": "dead_stock",
        "priority": "high",
        "supporting_data": { "product_id": 14, "product_name": "Clay Mask", "stock": 25 },
        "ai_explanation": "Clay Mask memiliki 25 unit stok namun tidak terjual dalam 30 hari...",
        "ai_recommendation": "Buat promo bundling dengan produk terlaris atau diskon 20%..."
      }
    ]
  }
}
```

### `GET /insights` — hasil analisis terakhir (persisten)

Membaca baris terakhir tabel `insight_runs` — bertahan setelah restart backend.
`{"generated_at": "...", "gaps": [...]}`; kosong bila belum pernah ada analisis.

### `POST /marketing/generate` — alur 3 (RAG)

Backend mengambil data nyata dulu (produk M2, segmen M1, tren M3), menyusun prompt, baru memanggil AI.

```json
// request
{
  "goal": "clearance stok clay mask",
  "product_id": 14,
  "segment_id": 3,
  "tone": "friendly",
  "channel": "whatsapp"
}
// response
{
  "success": true,
  "data": {
    "generated_text": "Hai! Lagi ada promo spesial buat kamu...",
    "context_used": {
      "product": { "name": "Clay Mask", "price": 89000.00, "stock": 25 },
      "segment": { "name": "tidak_aktif", "customers_count": 15 },
      "trend": { "best_seller_30d": "Serum Vitamin C" }
    }
  }
}
```

### `POST /campaigns` — simpan kampanye (setelah admin edit teks)

```json
// request
{
  "name": "Win-back tidak aktif Des",
  "goal": "aktifkan pelanggan tidak aktif",
  "segment_id": 3, "product_id": null,
  "channel": "whatsapp", "tone": "friendly",
  "insight_note": "15 pelanggan tidak aktif >90 hari (gap: inactive_customers)",
  "content": "Hai! Kami kangen kamu..."
}
// response
{ "success": true, "data": { "campaign_id": 7 } }
```

### `GET /campaigns` — riwayat kampanye

```json
{
  "success": true,
  "data": [
    {
      "id": 7, "name": "Win-back tidak aktif Des", "channel": "whatsapp",
      "segment": "tidak_aktif", "created_at": "2026-12-08T10:00:00Z",
      "content": "Hai! Kami kangen kamu..."
    }
  ]
}
```

---

## Tabel kepemilikan (ringkasan)

| Pemilik | Endpoint | Dipakai oleh |
|---------|----------|--------------|
| M1 | `GET /customers`, `GET /customers/{id}`, POST/PATCH/DELETE | M3 (order), M4 |
| M1 | `GET /customers/{id}/orders` | M4 |
| M1 | `GET /segments/{id}/customers`, `POST /segments/recalculate` | M4 |
| M2 | `GET /products`, `GET /products/{id}`, `GET /products/{id}/availability` | M3, M4 |
| M2 | `PATCH /products/{id}/stock` | M3 |
| M3 | `POST /orders`, `PATCH /orders/{id}/status`, `GET /orders` | Frontend M3 |
| M3 | `GET /analytics/summary`, `/top-products`, `/metrics` | M4 |
| M4 | `POST /insights/analyze`, `GET /insights` | Frontend M4 |
| publik | `GET /` (health), `POST /seed-demo` (muat data contoh) | Frontend |
| M4 | `POST /marketing/generate`, `POST /campaigns`, `GET /campaigns` | Frontend M4 |

Catatan: riwayat pembelian pelanggan berasal dari `orders` (M3); endpoint `/customers/{id}/orders` cukup membaca berdasarkan `orders.customer_id`.
