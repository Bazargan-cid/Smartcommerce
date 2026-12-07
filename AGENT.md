# AGENT.md — SmartCommerce AI

Panduan untuk AI coding agent yang bekerja di repo ini. Ikuti dokumen ini agar setiap perubahan konsisten dengan kontrak yang sudah disepakati tim.

Dokumen acuan utama: [`PRD.md`](./PRD.md) (kebutuhan produk) dan `API_CONTRACT.md` (kontrak endpoint, dibuat di Bagian 0).

---

## 1. Konteks Proyek

- **Event**: ILMUCODE Jom Bina Hackathon, 1–8 Des 2026.
- **Produk**: SmartCommerce AI — aplikasi toko online dengan AI yang membaca data nyata, mendeteksi gap bisnis, dan membantu owner membuat kampanye (konsep SLM + RAG).
- **Tim**: 4 member dengan modul masing-masing (lihat §3).
- **Kondisi repo**: aplikasi full-stack sudah jalan — FastAPI + MySQL di `backend/`,
  Next.js 16 (App Router, TypeScript) di `frontend/`. Deploy publik: Railway (backend)
  + Vercel (frontend). Pekerjaan lanjutan: polish + fitur dari daftar backlog.

## 2. Tech Stack

| Lapisan | Teknologi |
|---------|-----------|
| Frontend | Next.js 16 (App Router, TypeScript, Turbopack, cacheComponents) di `frontend/` |
| Backend | FastAPI + pymysql di `backend/`, port 8000 |
| Database | MySQL — 9 tabel (8 core + `insight_runs`) dengan foreign key (lihat PRD §6) |
| AI | API model AI eksternal (OpenAI-compatible), dipanggil dari backend (M4) |
| Deploy | Railway (backend, Dockerfile) + Vercel (frontend) |

Catatan frontend: Next.js versi ini berbeda dari pengetahuan umum — baca
`frontend/node_modules/next/dist/docs/` sebelum menulis kode Next bila ragu.

## 3. Kepemilikan Modul (jangan menyeberang tanpa koordinasi)

| Member | Modul | Domain data |
|--------|-------|-------------|
| M1 | Pelanggan & segmentasi | `customers`, `customer_segments` |
| M2 | Produk & stok | `products`, `product_categories` |
| M3 | Order & dashboard | `orders`, `order_items`, analytics |
| M4 | AI engine | `campaigns`, `campaign_contents`, AI + gap rules |

Alur data: M1 & M2 adalah sumber data dasar → M3 memakai keduanya untuk order → M4 membaca ketiganya. M4 paling bergantung; jika endpoint yang dibutuhkan belum siap, gunakan data contoh (seed) dan ganti nanti.

## 4. Struktur Repo & Branch

```
Smartcommerce/
├── PRD.md
├── AGENT.md
├── API_CONTRACT.md        # kontrak endpoint antar modul (disepakati Bagian 0)
├── backend/
│   ├── schema.sql         # 8 tabel + FK, satu file untuk semua
│   ├── seed/              # data contoh: 30 produk, 50 pelanggan, 200 order
│   └── .env.example
└── frontend/              # React
```

- Satu branch per member (`member-1`, `member-2`, `member-3`, `member-4`).
- Merge ke `main` dengan urutan **M2 → M1 → M3 → M4** (sesuai dependensi).
- Setelah Bagian 0 selesai, **tidak mengubah nama tabel/kolom/endpoint tanpa memberi tahu grup** dan memperbarui `schema.sql` / `API_CONTRACT.md`.

## 5. Konvensi Kode

### Penamaan

| Element | Convention |
|---------|------------|
| File | camelCase untuk JS/React; snake_case untuk SQL/Python |
| Fungsi | camelCase (JS), snake_case (SQL/Python) |
| Kelas/komponen React | PascalCase |
| Konstanta | SCREAMING_SNAKE_CASE |
| Tabel/kolom DB | snake_case, singular/plural sesuai `schema.sql` |

### Gaya

- Import relatif (`./hooks/useAuth`, `../components/Button`).
- Error handling: try-catch, lempar pesan yang ramah pengguna, log detail di sisi teknis.
- Frontend tidak memvalidasi ulang aturan bisnis — backend adalah sumber kebenaran.

### Commit (conventional commits)

Format: `type(scope): pesan singkat` — mood imperatif, baris pertama ≤ ~65 karakter.

```
feat(customers): add CRUD endpoints
fix(orders): recalculate total from products price
docs(prd): translate workflow PDF into PRD
test(segments): add segmentation rule tests
chore(db): seed 200 sample orders
```

Tipe yang dipakai: `feat`, `fix`, `docs`, `test`, `chore`, `refactor`.

## 6. Aturan Kerja per Fase (dari PRD §11)

| Fase | Fokus |
|------|-------|
| Bagian 0 | Repo, branch, `.env.example`, `schema.sql`, `API_CONTRACT.md`, seed — **wajib selesai sebelum lain mulai** |
| Bagian 1 | CRUD dasar + tampilan daftar per modul |
| Bagian 2 | Endpoint untuk modul lain + impor CSV |
| Bagian 3 | Metrik (M3), analisis gap & rekomendasi (M4) |
| Bagian 4 | Integrasi via GitHub (urutan merge M2→M1→M3→M4) |
| Bagian 5 | Uji alur utuh + demo 3–5 menit |

## 7. Invariant yang Tidak Boleh Dilanggar

1. **Total order dihitung backend** dari harga di tabel `products` — harga dari frontend tidak dipercaya.
2. **Stok dicek sebelum order disimpan** dan dikurangi setelahnya; dikembalikan jika order dibatalkan.
3. **Order + item disimpan dalam satu transaksi** — tidak ada order tanpa item.
4. **Hanya order `completed` yang dihitung sebagai revenue** di dashboard.
5. **AI tidak menghitung angka.** Angka dan gap dihitung backend dengan SQL; AI hanya menjelaskan dan merekomendasi. Prompt harus menyertakan data nyata hasil query dan instruksi "Gunakan HANYA data di bawah" (RAG tanpa vector DB untuk MVP).
6. **Jangan menambah fitur baru setelah integrasi (Bagian 4)** — perbaiki error saja.

## 8. Pola Umum

### Impor CSV (M1, M2, M3)
Endpoint menerima upload CSV, validasi header, map ke kolom tabel terkait, lempar baris gagal dengan pesan jelas, jangan batalkan seluruh impor untuk satu baris salah.

### Deteksi gap (M4)
Aturan ditulis sebagai SQL langsung ke data contoh dulu (jangan menunggu endpoint M3 siap), hasil berupa daftar gap + tingkat prioritas + data pendukung, lalu dikirim ke model AI untuk penjelasan & rekomendasi. Lihat daftar gap di PRD §10.

### Generator kampanye (M4)
Ambil data nyata (produk/harga/stok, pelanggan di segmen, tren) → susun prompt (instruksi + data + permintaan, template di PRD §9 Alur 3) → panggil AI → simpan ke `campaigns` + `campaign_contents`.

### Segmentasi (M1)
Ambang: aktif = order ≤ 30 hari; tidak aktif = > 90 hari (usulan, boleh disesuaikan). Simpan hasil di `customer_segments`; pastikan mudah dibaca M4 lewat `GET /segments/{id}/customers`.

## 9. Definisi Selesai (untuk demo)

- CRUD pelanggan, produk, order berjalan.
- Alur order utuh: pilih pelanggan + produk → total dihitung backend → stok berkurang.
- Dashboard menampilkan revenue, jumlah order, produk terlaris, filter channel.
- **Satu alur analisis AI jalan end-to-end**: analisis gap → pilih gap → generate kampanye → simpan.

Jika waktu habis, pemotongan dari urutan: kotak tanya bebas → impor CSV → segmentasi. Tidak boleh dipotong: CRUD, order, dashboard, dan satu alur analisis AI.

## 10. Testing

- Minimal: uji manual alur utuh per Bagian 5 (impor CSV → dashboard → analisis AI → kampanye).
- Bila menulis automated test, gunakan pola `*.test.js`, target cakupan 80% untuk modul yang bersangkutan.

## 11. Referensi

- `PRD.md` — kebutuhan lengkap, data model, kontrak API, alur, gap rules.
- `API_CONTRACT.md` — nama endpoint dan bentuk JSON yang tetap untuk semua modul.
- Dokumen sumber: "SmartCommerce AI Workflow" (PDF, 10 halaman, ILMUCODE Jom Bina Hackathon).
