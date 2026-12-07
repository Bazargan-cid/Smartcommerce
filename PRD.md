# PRD — SmartCommerce AI

> Product Requirements Document untuk hackathon **ILMUCODE: Jom Bina (1–8 Des 2026)**.
> Diterjemahkan dari dokumen "SmartCommerce AI Workflow" (PDF, 10 halaman).

---

## 1. Ringkasan

SmartCommerce AI adalah solusi pasar daring (online market solution) yang membantu **owner brand bertumbuh**. AI membaca data toko (pelanggan, produk, order), menemukan apa yang masih kurang (**gap**), lalu membantu owner menutupinya lewat rekomendasi dan konten kampanye.

Konsep inti berlaku untuk toko online apa pun, bukan satu jenis bisnis saja.

### Dasar akademik

Sistem mengacu pada paper tentang **SLM + RAG**: AI tidak menebak. AI mengambil data nyata (stok, harga, riwayat pembelian) dari database lebih dulu, baru menulis. Angka dan gap dihitung backend dengan SQL; AI hanya menjelaskan dan merekomendasikan — sehingga AI tidak bisa mengarang angka.

---

## 2. Tujuan & Nilai Jual

| # | Tujuan |
|---|--------|
| 1 | Satu aplikasi terintegrasi: CRM, produk & stok, order, dan AI engine dalam satu repo |
| 2 | Dashboard metrik toko (revenue, order, produk terlaris) dengan filter per channel |
| 3 | Deteksi gap bisnis otomatis dari data nyata, lengkap dengan prioritas |
| 4 | Penjelasan dan rekomendasi AI yang berbasis data (anti-halusinasi) |
| 5 | Generator konten kampanye (email/WhatsApp/IG) yang menyuntikkan data toko ke prompt |
| 6 | Alur multi-marketplace: kolom `channel` (shopee, tokopedia, lazada, manual) di order |

**Nilai jual ada di langkah 3–6 lingkaran pertumbuhan** — modul CRM, produk, dan order bukan tujuan akhir, melainkan sumber data supaya AI bisa melihat kondisi toko yang sebenarnya.

---

## 3. Pengguna

- **Owner brand / admin toko** — pengguna utama: melihat dashboard, membaca analisis AI, membuat dan menyimpan kampanye.
- **Admin operasional** — mengelola pelanggan, produk, stok, dan order (termasuk impor CSV laporan marketplace).

---

## 4. Lingkaran Pertumbuhan (inti sistem)

1. **Data toko** masuk — pelanggan, produk, order.
2. **Hitung metrik** — SQL, angka pasti.
3. **Deteksi gap** — aturan + ambang batas.
4. **AI menjelaskan gap** dan memberi rekomendasi.
5. **Owner memilih tindakan.**
6. **AI membuat konten kampanye.**
7. **Dijalankan → order baru masuk** → kembali ke langkah 1.

---

## 5. Arsitektur & Teknologi

| Lapisan | Teknologi |
|---------|-----------|
| Frontend | React |
| Backend & modul | REST API (satu aplikasi terintegrasi) |
| Database | MySQL — 8 tabel dengan foreign key |
| AI | API model AI eksternal (SLM) |
| Retrieval (RAG) | Query SQL biasa, hasilnya disuntikkan ke prompt sebagai konteks — **tanpa vector database untuk MVP** |

### Struktur repo

```
Smartcommerce/
├── backend/          # REST API, schema.sql, seed
└── frontend/         # React
```

Dengan `schema.sql`, `API_CONTRACT.md`, `.env.example`, dan branch per member.

### Dependensi antar modul

- **Member 1 (Customers)** dan **Member 2 (Products)** = sumber data dasar.
- **Member 3 (Orders + Analytics)** memakai keduanya untuk membuat order.
- **Member 4 (AI engine)** membaca ketiganya — paling bergantung pada yang lain.

---

## 6. Data Model — 8 tabel

> Skema ditulis Member 3 di Bagian 0. Setelah disepakati, **tidak ada yang mengubah nama tabel atau kolom tanpa memberi tahu grup**.

| Tabel | Pemilik | Catatan |
|-------|---------|---------|
| `customers` | M1 | Data pelanggan |
| `customer_segments` | M1 | Hasil segmentasi (VIP, aktif, tidak aktif, baru) — dibaca M4 untuk target kampanye |
| `products` | M2 | Harga & stok — sumber kebenaran harga order |
| `product_categories` | M2 | Kategori produk |
| `orders` | M3 | Ada kolom `channel` (shopee, tokopedia, lazada, manual) agar cerita multi-marketplace terlihat |
| `order_items` | M3 | Item order, `product_id` + harga dari database |
| `campaigns` | M4 | Kampanye tersimpan (bisa menyimpan hasil analisis sebagai alasan kampanye dibuat) |
| `campaign_contents` | M4 | Konten/kampanye yang dihasilkan AI |

**Data contoh (seed):** satu toko skincare — 30 produk, 50 pelanggan, 200 order.

---

## 7. Modul & Pembagian Kerja (4 member)

### Member 1 — Pelanggan & Segmentasi

| Bagian | Pekerjaan |
|--------|-----------|
| 1 | CRUD pelanggan (`customers`); halaman daftar, form tambah/edit, pencarian, filter |
| 2 | `GET /customers/{id}/orders` (riwayat pembelian); halaman profil pelanggan + riwayat; impor CSV pelanggan |
| 3 | Aturan segmen (VIP, aktif, tidak aktif, baru) dan `GET /segments/{id}/customers`; halaman segmentasi |

Aturan segmen: banyak order / total belanja tinggi → **VIP**; order baru dalam 30 hari → **Aktif**; tidak order > 90 hari → **Tidak aktif**; belum pernah order → **Baru**. Ambang (30/90 hari) hanya usulan, bisa diganti. Segmen harus mudah dibaca Member 4.

### Member 2 — Produk & Stok

| Bagian | Pekerjaan |
|--------|-----------|
| 1 | CRUD produk dan kategori (`products`, `product_categories`); katalog, form, pencarian |
| 2 | `PATCH /products/{id}/stock` dan `GET /products/{id}/availability`; tampilan stok dengan tanda stok rendah; impor CSV produk |
| 3 | Bantu Member 3 menguji (stok berkurang dan kembali); rapikan halaman kategori |

### Member 3 — Order & Dashboard

| Bagian | Pekerjaan |
|--------|-----------|
| 1 | CRUD order dan item, **total dihitung backend dari harga di `products`**; halaman daftar & form order baru |
| 2 | Pergantian status; stok dikurangi/dikembalikan lewat Member 2; impor CSV order (laporan marketplace) dengan kolom `channel` |
| 3 | `GET /analytics/summary`, `GET /analytics/top-products`, `GET /analytics/metrics`; dashboard: revenue, jumlah order, produk terlaris, filter per channel |

### Member 4 — AI Engine

| Bagian | Pekerjaan |
|--------|-----------|
| 1 | Sambungkan API model AI, buat fungsi pemanggil di backend; tulis prompt dasar, uji dengan data contoh |
| 2 | Aturan deteksi gap dengan SQL langsung ke data contoh (jangan menunggu M3) → `POST /insights/analyze` menghasilkan daftar gap + rekomendasi |
| 3 | `POST /marketing/generate` (simpan & lihat riwayat kampanye); halaman analisis bisnis; ganti sumber data ke endpoint M1/M2/M3 jika sudah siap; tambahan bila sempat: kotak tanya bebas |

---

## 8. Kontrak API Antar Modul

> Ditetapkan di `API_CONTRACT.md` (Bagian 0) — **disepakati dulu sebelum modul lain mulai.**

| Pemilik | Endpoint | Dipakai oleh |
|---------|----------|--------------|
| M1 | `GET /customers`, `GET /customers/{id}` | M3 (order), M4 |
| M1 | `GET /customers/{id}/orders` (riwayat) | M4 |
| M1 | `GET /segments/{id}/customers` | M4 |
| M2 | `GET /products`, `GET /products/{id}`, `GET /products/{id}/availability` | M3, M4 |
| M2 | `PATCH /products/{id}/stock` | M3 (kurangi/kembalikan stok) |
| M3 | `POST /orders`, `PATCH /orders/{id}/status` | Frontend M3 |
| M3 | `GET /analytics/summary`, `GET /analytics/top-products`, `GET /analytics/metrics` | M4 (tren, deteksi gap) |
| M4 | `POST /insights/analyze`, `GET /insights` | Frontend M4 |
| M4 | `POST /marketing/generate`, `POST /campaigns`, `GET /campaigns` | Frontend M4 |

Catatan: riwayat pembelian pelanggan berasal dari tabel `orders` (M3), endpoint cukup membaca berdasarkan `orders.customer_id`.

---

## 9. Alur Pengguna (5 alur)

### Alur 0 — Analisis gap oleh AI
Owner buka "Analisis bisnis" → `POST /insights/analyze` → backend query penjualan/stok/pelanggan → terapkan aturan → daftar gap + prioritas → gap + data pendukung dikirim ke AI → rekomendasi tindakan → owner pilih "Buat kampanye untuk ini" → lanjut Alur 3. Hasil analisis bisa disimpan di `campaigns` sebagai catatan alasan (tabel baru tidak wajib untuk MVP).

### Alur 1 — Membuat order
Admin klik "Order baru" → `GET /customers?search=` → `GET /products?available=true` → pilih pelanggan, produk, jumlah → `POST /orders`. Pelanggan dan produk **dipilih, tidak diketik ulang**. Backend: cek stok → hitung total dari harga di `products` → kurangi stok → order dibuat (status `pending`).

### Alur 2 — Status order
`pending` → `paid` → `shipped` → `completed`; cabang `cancelled` (stok dikembalikan). Hanya `completed` dihitung sebagai revenue di dashboard. Jika waktu mepet: boleh dipersingkat jadi `pending`, `completed`, `cancelled`.

### Alur 3 — Membuat konten kampanye (eksekusi RAG)
Admin isi form (tujuan, produk, segmen, tone) → `POST /marketing/generate` → backend ambil data nyata (produk/harga/stok dari M2, pelanggan di segmen dari M1, produk terlaris/tren dari M3) → susun prompt → kirim ke AI → tampilkan hasil → admin edit → Simpan (`POST /campaigns` → `campaigns` + `campaign_contents`).

Template prompt:

```
Kamu asisten marketing toko online.
Gunakan HANYA data di bawah. Jangan mengarang harga atau stok.
PRODUK: {nama, harga, stok}
SEGMEN: {nama_segmen, jumlah_pelanggan, kebiasaan_beli}
TREN: {produk_terlaris_30_hari}
PERMINTAAN: {tujuan}, tone {tone}, channel {email/WhatsApp/IG}
Tulis konten kampanye.
```

### Alur 4 — Segmentasi pelanggan
Admin buka halaman Segmentasi → backend M1 baca `customers` + riwayat order → terapkan aturan → simpan ke `customer_segments` → dipakai Member 4 untuk target kampanye.

---

## 10. Aturan Deteksi Gap

| Gap | Dihitung dari | Contoh rekomendasi AI |
|-----|---------------|----------------------|
| Stok mati | `products` (M2) + `order_items` (M3): ada stok, tidak laku 30 hari | Promo bundling atau diskon |
| Produk terlaris hampir habis | `products` (M2) + penjualan (M3) | Restock sekarang, tahan promo |
| Pelanggan tidak aktif > 90 hari | `customers` (M1) + `orders` (M3) | Kampanye win-back khusus segmen |
| Repeat purchase rendah | `orders` per customer (M1, M3) | Program loyalitas, pesan terima kasih setelah order pertama |
| Revenue turun vs periode lalu | `orders` (M3) | Cari produk/segmen penyebab, usulkan kampanye |
| Banyak order dibatalkan | status order (M3) | Periksa stok, harga, proses pembayaran |
| Pendapatan terkonsentrasi | `order_items`, `products`, `customers` | Dorong produk lain, tambah pelanggan baru |

Daftar ini usulan awal; karena memakai kolom umum (stok, harga, tanggal order, status), aturan yang sama berlaku untuk toko apa pun.

---

## 11. Rencana Kerja (6 bagian)

| Bagian | Isi | Durasi patokan |
|--------|-----|----------------|
| **0** | Sepakat bersama: repo GitHub (`backend/`, `frontend/`), branch per member, `.env.example`, `schema.sql` (8 tabel), `API_CONTRACT.md`, data seed | ~45 menit, malam pertama — wajib selesai sebelum lain mulai |
| **1** | Fondasi per modul: tabel, CRUD dasar, tampilan daftar | paralel per member |
| **2** | Endpoint untuk modul lain + impor CSV (pintu masuk data) | paralel per member |
| **3** | Metrik & AI: M3 menyediakan metrik, M4 menjalankan analisis gap & rekomendasi | paralel per member |
| **4** | Integrasi lewat GitHub: gabungkan semua modul | urutan merge: **M2 → M1 → M3 → M4** (M3 butuh produk+pelanggan, M4 butuh semuanya) |
| **5** | Uji alur utuh & demo — semua ikut | akhir |

### Urutan kerja jika waktu sangat sempit

1. Satu orang menulis skema MySQL (8 tabel + FK), semua memakai file yang sama.
2. Semua membuat endpoint GET sederhana dengan data contoh, supaya modul lain bisa mulai tanpa menunggu.
3. M1 & M2 selesaikan CRUD; M3 selesaikan alur order; M4 selesaikan prompt dan tombol generate.
4. Gabungkan lewat GitHub, jalankan Alur 1–3 dari awal sampai akhir, siapkan demo.

### Demo & uji akhir

- Jalankan **satu skenario utuh**: impor CSV → lihat dashboard → buka analisis AI → pilih satu gap → buat kampanye → simpan.
- Perbaiki error yang muncul. **Jangan menambah fitur baru setelah titik ini.**
- Naskah demo 3–5 menit; tentukan siapa yang bicara di tiap langkah.

**Urutan pemotongan jika waktu habis:** kotak tanya bebas dulu → impor CSV → segmentasi.
**Tidak boleh dipotong:** CRUD, order, dashboard, dan satu alur analisis AI yang jalan.

---

## 12. Aturan Keamanan Data (non-fungsional)

1. Pelanggan dan produk dipilih dari data M1/M2, tidak diketik ulang.
2. Backend order menghitung total sendiri dari harga di `products` — **harga dari frontend tidak dipercaya**.
3. Stok dicek sebelum order disimpan, dikurangi setelahnya.
4. Order dan item disimpan dalam **satu transaksi** — tidak ada order tanpa item.
5. AI hanya boleh menyebut harga dan stok yang ada di database (RAG: retrieval dulu, prompt kemudian).
