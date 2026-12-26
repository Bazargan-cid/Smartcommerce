# SmartCommerce AI

Online market solution — AI membaca data toko, menemukan gap bisnis, lalu membantu owner
menutupnya lewat rekomendasi dan konten kampanye (konsep RAG: angka dihitung SQL, AI hanya
menjelaskan). Hackathon ILMUcode: Jom Bina 1–8 Des 2026.

Dokumen: [`PRD.md`](./PRD.md) (kebutuhan), [`AGENT.md`](./AGENT.md) (konvensi),
[`API_CONTRACT.md`](./API_CONTRACT.md) (kontrak endpoint).

## Stack

- **Backend**: FastAPI + pymysql (Python 3.10+), port 8000
- **Frontend**: Next.js (App Router, TypeScript), port 3000
- **Database**: MySQL / MariaDB — 8 tabel dengan foreign key (`backend/schema.sql`)

## Cara menjalankan

1. **Database** — siapkan MySQL kosong, lalu muat skema dan data contoh:

   ```bash
   mysql -u root < backend/schema.sql
   mysql -u root < backend/seed/seed.sql
   ```

   Data contoh: toko skincare, 30 produk, 50 pelanggan, 200 order (deterministik, seed=42).

2. **Backend**:

   ```bash
   cd backend
   pip install -r requirements.txt
   cp .env.example .env          # isi DB_PASSWORD dan AI_API_KEY bila ada
   python -m uvicorn main:app --reload --port 8000
   ```

   Tanpa `AI_API_KEY`, modul AI jalan di mode lokal (penjelasan template berbasis data).

3. **Frontend**:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   Buka http://localhost:3000. Secara default frontend memanggil `http://localhost:8000/api`
   — untuk pengembangan lokal tidak perlu file env apa pun.
   `NEXT_PUBLIC_API_URL` hanya perlu diisi saat deploy (mis. di Vercel, diarahkan ke
   URL publik backend); semua file `.env*` di-gitignore, jadi tidak di-commit.

## Multi-user: sign up & login

Buka situs → landing page menjelaskan manfaat → **Daftar gratis** (toko baru mulai
kosong) atau **Coba demo** (`owner@smartcommerce.test` / `demo123`, data contoh siap).
Setiap akun = toko sendiri (data terpisah per user). Toko baru bisa memuat data contoh
dari dashboard ("Muat data contoh") untuk melihat semua fitur bekerja.

## Channels — data sources & Developer API

Halaman **Channels** (menu sidebar) adalah pusat koneksi data:
- **Katalog konektor** dengan maturity jujur: WooCommerce/Shopify/Shopee/Lazada/TikTok Shop = "Coming soon" (Fase 2-3, butuh persetujuan platform); Developer API & File import = Live sekarang.
- **Developer API** — push order dari sistem MANA PUN (Zapier/Make/n8n/script):

```bash
# 1. buat key di halaman Channels (ditampilkan sekali saja)
# 2. push order:
curl -X POST <backend>/api/v1/ingest/orders   -H "X-Api-Key: scai_..." -H "Content-Type: application/json"   -d '{"orders":[{"external_order_id":"ORD-1","channel":"manual","status":"paid",
       "items":[{"name":"Serum","quantity":1,"unit_price":89000}]}]}'
```

Re-post order yang sama dengan status berbeda → order diperbarui (idempoten).
Batch maks 500, rate limit 60 req/menit per key.
- **Store settings** — currency (ISO 4217) & timezone per toko.
- Impor file kini mendukung **XLSX** selain CSV (preset pemetaan marketplace
  ditandai UNVERIFIED sampai file contoh asli diverifikasi).

## Impor laporan marketplace asli

Halaman **Orders → Import CSV** menjalankan wizard 3 langkah: unggah → perbaiki
pemetaan kolom (auto-detect Shopee/Tokopedia/Lazada) → dry-run → konfirmasi.
Impor ulang file yang sama tidak menduplikasi order (cocok berdasarkan order id).
Pemetaan kolom tersimpan per toko per channel. Uji parser: `python test_importer.py`.

## Impor CSV untuk demo

- Order (laporan marketplace): `backend/seed/sample_orders.csv` via halaman Order →
  "Impor CSV", atau `POST /api/orders/import`. Order historis (default `completed`),
  tanpa mengurangi stok, lalu segmen dihitung ulang otomatis.
- Pelanggan: `POST /api/customers/import` (kolom `name,email,phone,address,channel`).
- Produk: `POST /api/products/import` (kolom `sku,name,category_id,description,price,stock`).

## Struktur

```
backend/
├── main.py               # app FastAPI
├── helpers.py            # koneksi DB + response standar
├── metrics.py            # perhitungan metrik bersama (M3/M4)
├── routers/              # customers (M1), products (M2), orders (M3), ai (M4)
├── schema.sql            # 8 tabel + FK
└── seed/                 # seed_generator.py, seed.sql, sample_orders.csv
frontend/
└── app/                  # dashboard, order, pelanggan, produk, segmentasi, analisis AI
```
