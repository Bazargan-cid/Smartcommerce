-- SmartCommerce AI — schema.sql
-- 8 tabel dengan foreign key. Ditetapkan di Bagian 0.
-- Setelah file ini disepakati, tidak ada yang mengubah nama tabel/kolom
-- tanpa memberi tahu grup dan memperbarui file ini + API_CONTRACT.md.

CREATE DATABASE IF NOT EXISTS railway;
USE railway;

-- ============================================================
-- M1 — Pelanggan & segmentasi
-- ============================================================

CREATE TABLE customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NULL,
  external_id VARCHAR(100) NULL,
  phone VARCHAR(30),
  address VARCHAR(255),
  channel VARCHAR(20) DEFAULT 'manual',          -- shopee, tokopedia, lazada, manual
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE customer_segments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,              -- VIP, aktif, tidak_aktif, baru
  description VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Hasil segmentasi: pelanggan vs segmen (relasi many-to-many,
-- segmen bisa dihitung ulang tanpa menghapus pelanggan)
CREATE TABLE customer_segment_map (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  segment_id INT NOT NULL,
  assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (segment_id) REFERENCES customer_segments(id) ON DELETE CASCADE,
  UNIQUE KEY uq_customer_segment (customer_id, segment_id)
);

-- ============================================================
-- M2 — Produk & stok
-- ============================================================

CREATE TABLE product_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255),
  owner_id INT NULL
);

CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT,
  sku VARCHAR(50) NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  price DECIMAL(12,2) NOT NULL,
  stock INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES product_categories(id) ON DELETE SET NULL
);

-- ============================================================
-- M3 — Order & analytics
-- ============================================================

CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  channel VARCHAR(20) NOT NULL DEFAULT 'manual', -- shopee, tokopedia, lazada, manual
  status ENUM('pending','paid','shipped','completed','cancelled') NOT NULL DEFAULT 'pending',
  external_order_id VARCHAR(100) NULL,
  raw_status VARCHAR(50) NULL,
  currency CHAR(3) NULL,
  total DECIMAL(12,2) NOT NULL DEFAULT 0,        -- dihitung backend dari harga di products
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  INDEX idx_orders_customer (customer_id),
  INDEX idx_orders_status (status),
  INDEX idx_orders_channel (channel),
  INDEX idx_orders_created (created_at)
);

CREATE TABLE order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,             -- snapshot harga saat order (tetap dari products)
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id),
  UNIQUE KEY uq_order_product (order_id, product_id),
  INDEX idx_items_product (product_id)
);

-- ============================================================
-- M4 — AI engine (kampanye & insight)
-- ============================================================

CREATE TABLE campaigns (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  goal VARCHAR(255),                             -- tujuan kampanye
  segment_id INT,                                -- target segmen (boleh NULL = semua pelanggan)
  product_id INT,                                -- produk terkait (boleh NULL)
  channel VARCHAR(30),                           -- email / whatsapp / instagram
  tone VARCHAR(50),                              -- tone konten
  insight_note TEXT,                             -- catatan alasan kampanye (hasil analisis gap)
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (segment_id) REFERENCES customer_segments(id) ON DELETE SET NULL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE campaign_contents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  campaign_id INT NOT NULL,
  content TEXT NOT NULL,                         -- teks kampanye hasil AI (sudah diedit admin)
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
);

-- ============================================================
-- Seed dasar: segmen standar (pelanggan mengisi lewat alur 4)
-- ============================================================

INSERT INTO customer_segments (name, description) VALUES
  ('VIP',          'Banyak order dan total belanja tinggi'),
  ('aktif',        'Ada order baru dalam 30 hari'),
  ('tidak_aktif',  'Tidak order lebih dari 90 hari'),
  ('baru',         'Belum pernah order');

-- ============================================================
-- Connector framework (per-owner)
-- ============================================================

CREATE TABLE IF NOT EXISTS shop_connections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  owner_id INT NOT NULL,
  platform VARCHAR(30) NOT NULL,
  auth_type VARCHAR(10) NOT NULL DEFAULT 'oauth2',
  external_shop_id VARCHAR(100) NOT NULL DEFAULT '',
  display_name VARCHAR(100),
  credentials_enc TEXT,
  status ENUM('connected','needs_reauth','error','paused') NOT NULL DEFAULT 'connected',
  last_sync_at DATETIME NULL,
  last_success_at DATETIME NULL,
  last_synced_to DATETIME NULL,
  last_error TEXT,
  locked_until DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_shop_conn_owner_platform_shop (owner_id, platform, external_shop_id)
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  connection_id INT NOT NULL,
  owner_id INT NOT NULL,
  sync_trigger VARCHAR(10) NOT NULL DEFAULT 'manual',
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'running',
  orders_new INT DEFAULT 0,
  orders_updated INT DEFAULT 0,
  orders_skipped INT DEFAULT 0,
  warnings JSON,
  error_text TEXT
);

CREATE TABLE IF NOT EXISTS oauth_states (
  nonce VARCHAR(64) PRIMARY KEY,
  owner_id INT NOT NULL,
  platform VARCHAR(30) NOT NULL,
  expires_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id INT AUTO_INCREMENT PRIMARY KEY,
  owner_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  prefix VARCHAR(12) NOT NULL,
  key_hash VARCHAR(64) NOT NULL,
  last_used_at DATETIME NULL,
  revoked_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_api_keys_hash (key_hash),
  INDEX idx_api_keys_owner (owner_id)
);

CREATE TABLE IF NOT EXISTS store_settings (
  owner_id INT PRIMARY KEY,
  currency CHAR(3) NOT NULL DEFAULT 'IDR',
  timezone VARCHAR(50) NOT NULL DEFAULT 'Asia/Jakarta'
);

-- ============================================================
-- Impor laporan marketplace (per-owner)
-- ============================================================

CREATE TABLE IF NOT EXISTS import_mappings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  owner_id INT NOT NULL,
  channel VARCHAR(20) NOT NULL,
  mapping JSON NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_import_mappings_owner_channel (owner_id, channel)
);

-- ============================================================
-- Auth (login) — dibuat IF NOT EXISTS juga saat startup
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NULL,
  external_id VARCHAR(100) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('owner','staff') NOT NULL DEFAULT 'owner',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- Hasil analisis AI (M4) — dibuat IF NOT EXISTS juga saat startup
-- ============================================================

CREATE TABLE IF NOT EXISTS insight_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  payload JSON
);
