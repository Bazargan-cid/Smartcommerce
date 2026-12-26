# Connector Research Notes (Fase 2/3)

> Sumber: dokumentasi resmi masing-masing platform (URL di tiap bagian).
> Semua detail di bawah diambil langsung dari halaman dokumen resmi saat riset,
> bukan dari ingatan. Item bertanda UNVERIFIED belum diuji dengan akun nyata.

---

## WooCommerce (Fase 2 — self-serve, bisa live)

**Sumber**: https://woocommerce.github.io/woocommerce-rest-api-docs/
(sections: Authentication, Orders, Overview)

**Auth (api_key — HTTP Basic)**:
- Key dibuat seller di WooCommerce → Settings → Advanced → REST API → Add Key,
  pilih permission **Read** (read-only untuk kita). Format: `ck_...` + `cs_...`
- **HTTPS**: HTTP Basic auth (`-u ck:cs`) — recommended & yang kita dukung.
  Plain HTTP memaksa OAuth 1.0a one-legged (HMAC-SHA256) — kita TIDAK mendukung
  (wajib https sesuai SSRF guard yang sudah dibangun).
- Keys mewarisi role/capability user pembuatnya; hapus user = key mati.

**Orders endpoint**: `GET {store_url}/wp-json/wc/v3/orders`
- Pagination: `page` (1-based), `per_page` (default 10, max ditentukan server);
  total di header `X-WP-Total` / `X-WP-TotalPages`
- Date filter: `after` & `before` (ISO8601) — cocok untuk window sync
- Status filter: `any` (default), pending, processing, on-hold, completed,
  cancelled, refunded, failed
- Response: `id` (int), `status`, `currency`, `customer_id`, `billing.email`,
  `billing.phone`, `date_created` (ISO8601), `total` (string 2 desimal),
  `line_items[{product_id, variation_id, sku, quantity, price, subtotal, total}]`,
  `shipping_total`, `discount_total`

**Status mapping ke kanonik kita**:
| WooCommerce | SmartCommerce |
|---|---|
| pending, on-hold | pending |
| processing | paid |
| (tidak ada shipped eksplisit — pakai note/kurir) | — |
| completed | completed |
| cancelled, failed | cancelled |
| refunded | cancelled (raw_status='refunded' disimpan) |

**Kunjungan berikutnya (Fase 2)**: implement `WooCommerceConnector(Connector)`
dengan auth_type='api_key', input URL + ck + cs, `validate_shop_url` SSRF guard,
test_connection = GET /wp-json/wc/v3/system_status (atau orders?per_page=1).

---

## Shopify (Fase 2 — GraphQL Admin API)

**Sumber**: https://shopify.dev/docs/api/admin-graphql/latest/queries/orders
dan https://shopify.dev/docs/api/admin-rest/latest/resources/order

**PENTING — REST Admin adalah legacy**:
- "The REST Admin API is a legacy API as of October 1, 2024"
- Sejak April 1, 2025, **app publik baru wajib GraphQL Admin API**
- Konfirmasi: hanya `orders` query GraphQL yang kita bangun (bukan REST
  orders.json)

**Endpoint & headers**:
- `POST https://{store}.myshopify.com/admin/api/{VERSION}/graphql.json`
- Header: `X-Shopify-Access-Token: {token}`
- Versi API dipin lewat env `SHOPIFY_API_VERSION` (default 2026-10)

**Query orders (cursor pagination)**:
```graphql
query Orders($query: String, $after: String) {
  orders(first: 50, after: $after, sortKey: PROCESSED_AT, reverse: true,
         query: $query) {
    nodes {
      id name createdAt processedAt updatedAt
      displayFinancialStatus displayFulfillmentStatus
      totalPriceSet { shopMoney { amount currencyCode } }
      customer { id email firstName lastName }
      lineItems(first: 20) {
        nodes { title variantTitle sku quantity
                discountedTotalSet { shopMoney { amount } } }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}
```
- Filter window: `query: "processed_at:>=2026-11-01 processed_at:<=2026-12-01"`
- Cursor pagination: `pageInfo.hasNextPage` + `endCursor`

**Batas penting**:
- **60 hari default**: tanpa scope `read_all_orders`, hanya order 60 hari
  terakhir yang terbaca. Scope `read_all_orders` **butuh review/approval
  Shopify** (Shopify community: read_all_orders approval thread).
  → UI harus menampilkan warning saat backfill 90 hari bila scope belum ada.
- **Protected customer data**: field `customer.email`/nama bisa ditolak bila
  app belum disetujui akses "protected customer data" (Shopify community:
  protected customer data error). Fallback: sync jalan dengan customer id
  saja + UI menjelaskan keterbatasan.
- Rate limit GraphQL: cost-based. Handle `THROTTLED` error dengan retry+backoff.

**Status mapping** (displayFinancialStatus/displayFulfillmentStatus):
| Shopify | SmartCommerce |
|---|---|
| PENDING / UNFULFILLED | pending |
| PAID / AUTHORIZED + UNFULFILLED | paid |
| (any) + FULFILLED | shipped |
| PAID + FULFILLED (atau CLOSED) | completed |
| VOIDED / CANCELLED | cancelled |

**Auth**: custom app access token (Admin API access token dari partner
dashboard, input manual oleh user) — scope minimum `read_orders`.

---

## Lazada (Fase 3 — beta, perlu persetujuan)

**Sumber**: https://open.lazada.com/apps/doc/doc?docId=121782 (Seller
Authorization Process), /auth/token/create, /auth/token/refresh, community
thread id=219

**Auth flow (OAuth 2.0)**:
1. URL authorize: `https://auth.lazada.com/oauth/authorize?response_type=code
   &redirect_uri={callback}&client_id={app_key}`
2. Seller login + authorize → `code` dikembalikan ke callback
   (code valid 30 menit, sekali pakai)
3. `POST /auth/token/create` (via LazopClient, HMAC sign appkey+secret)
   → access_token + refresh_token + country_user_info
4. Refresh: `/auth/token/refresh` — **refresh_token baru dikembalikan
   tiap refresh, harus disimpan** (rotasi)

**Masa berlaku token (dari docs, terverifikasi)**:
- App status "Online": access_token **30 hari**, refresh_token **180 hari**
- App status "Test": access_token 7 hari, refresh_token 30 hari
- **Refresh token TIDAK diperpanjang saat dipakai** — 180 hari dihitung dari
  authorization awal. Setelah itu seller wajib **reauthorize** (komunitas
  mengonfirmasi: "180天后又得授权" — tidak ada jalan pintas).
  → Alur "reauthorize" wajib ada di UI kita (status needs_reauth → tombol
  reconnect). Ini sesuai dengan apa yang sudah dibangun (sync_engine
  ConnectorAuthError → needs_reauth).
- Refresh disarankan 30 menit sebelum token kedaluwarsa.
- Kunci API: LazopClient signing HMAC (app_key, app_secret, timestamp,
  sign_method) — request signing, bukan Bearer.

**Kategori app & kebijakan auth** (docs "Configure seller authorization"):
3 kebijakan — ERP (via marketplace subscription), Seller In-house (whitelist
max 30), login-users (terbuka). Token duration bisa terikat durasi
subscription untuk kategori ERP.

---

## Shopee (Fase 3 — Open Platform v2, perlu approval app)

**Sumber**: koreksi plan review sebelumnya (perlu partner app approval).
Detail API dari dokumen open.shopee.com — implementasi menunggu kredensial.

- Auth: partner_id + partner_key (HMAC-SHA256 sign), OAuth flow shop
  authorize → get_token
- max_window_days: 15 (order list time_range terbatas ~15 hari/request)

---

## TikTok Shop (Fase 3 — jalur pengganti Tokopedia)

**Sumber**: pengumuman Tokopedia × TikTok Shop Seller Center launch
(Tokopedia Seller Center resmi bermigrasi ke TikTok Shop) + docs developer
Tokopedia: Open Platform → TTSPC (TikTok Shop Partner Center).

- **JANGAN membangun di atas Tokopedia Seller API lama** — status legacy.
- Jalur resmi sekarang: TikTok Shop Open API via TTSPC (registrasi developer
  terpisah, perlu approval).
- UNVERIFIED: detail endpoint order list — menunggu akses developer docs
  yang butuh login akun TTSPC.

---

## Ringkasan kematangan untuk registry

| Platform | Fase | Auth | Status implementasi |
|---|---|---|---|
| WooCommerce | 2 | api_key (HTTPS Basic) | siap implement — detail docs terverifikasi |
| Shopify | 2 | token (GraphQL Admin) | siap implement — GraphQL confirmed, REST legacy |
| Lazada | 3 | OAuth2 + LazopClient sign | detail auth terverifikasi; reauthorize flow wajib |
| Shopee | 3 | OAuth2 + HMAC partner | menunggu kredensial partner |
| TikTok Shop | 3 | OAuth2 (TTSPC) | UNVERIFIED — menunggu akses developer |
