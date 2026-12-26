"""Migrations for the connector framework (Fase 1) — idempotent, safe for
MySQL and MariaDB, never resets data. Uses information_schema checks
(the ADD COLUMN IF NOT EXISTS syntax is not supported by MySQL).

Tables:
  shop_connections  — one row per connected shop, per owner
  sync_runs         — audit trail of every sync
  oauth_states      — nonce -> owner mapping during OAuth flows
  api_keys          — Developer API keys (hash only, never raw)
  store_settings    — currency/timezone per owner

Columns added:
  orders.raw_status, orders.currency, customers.external_id (+ index)
  (orders.external_order_id + UNIQUE(owner_id,channel,external_order_id)
   already exist from the import feature)
"""
from helpers import db


def _column_exists(cur, table: str, column: str) -> bool:
    cur.execute(
        "SELECT COUNT(*) AS n FROM information_schema.columns "
        "WHERE table_schema = DATABASE() AND table_name = %s AND column_name = %s",
        (table, column))
    return cur.fetchone()["n"] > 0


def _table_exists(cur, table: str) -> bool:
    cur.execute(
        "SELECT COUNT(*) AS n FROM information_schema.tables "
        "WHERE table_schema = DATABASE() AND table_name = %s", (table,))
    return cur.fetchone()["n"] > 0


def _index_exists(cur, table: str, index: str) -> bool:
    cur.execute(
        "SELECT COUNT(*) AS n FROM information_schema.statistics "
        "WHERE table_schema = DATABASE() AND table_name = %s AND INDEX_NAME = %s",
        (table, index))
    return cur.fetchone()["n"] > 0


def ensure_connector_tables(cur):
    """Create every connector table/column if missing. Safe to call often."""

    if not _table_exists(cur, "shop_connections"):
        cur.execute(
            "CREATE TABLE shop_connections ("
            "  id INT AUTO_INCREMENT PRIMARY KEY,"
            "  owner_id INT NOT NULL,"
            "  platform VARCHAR(30) NOT NULL,"
            "  auth_type VARCHAR(10) NOT NULL DEFAULT 'oauth2',"
            "  external_shop_id VARCHAR(100) NOT NULL DEFAULT '',"
            "  display_name VARCHAR(100),"
            "  credentials_enc TEXT,"
            "  status ENUM('connected','needs_reauth','error','paused') "
            "    NOT NULL DEFAULT 'connected',"
            "  last_sync_at DATETIME NULL,"
            "  last_success_at DATETIME NULL,"
            "  last_synced_to DATETIME NULL,"
            "  last_error TEXT,"
            "  locked_until DATETIME NULL,"
            "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,"
            "  UNIQUE KEY uq_shop_conn_owner_platform_shop "
            "    (owner_id, platform, external_shop_id)"
            ")")

    if not _table_exists(cur, "sync_runs"):
        cur.execute(
            "CREATE TABLE sync_runs ("
            "  id INT AUTO_INCREMENT PRIMARY KEY,"
            "  connection_id INT NOT NULL,"
            "  owner_id INT NOT NULL,"
            "  sync_trigger VARCHAR(10) NOT NULL DEFAULT 'manual',"
            "  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,"
            "  finished_at DATETIME NULL,"
            "  status VARCHAR(20) NOT NULL DEFAULT 'running',"
            "  orders_new INT DEFAULT 0,"
            "  orders_updated INT DEFAULT 0,"
            "  orders_skipped INT DEFAULT 0,"
            "  warnings JSON,"
            "  error_text TEXT"
            ")")

    if not _table_exists(cur, "oauth_states"):
        cur.execute(
            "CREATE TABLE oauth_states ("
            "  nonce VARCHAR(64) PRIMARY KEY,"
            "  owner_id INT NOT NULL,"
            "  platform VARCHAR(30) NOT NULL,"
            "  expires_at DATETIME NOT NULL"
            ")")

    if not _table_exists(cur, "api_keys"):
        cur.execute(
            "CREATE TABLE api_keys ("
            "  id INT AUTO_INCREMENT PRIMARY KEY,"
            "  owner_id INT NOT NULL,"
            "  name VARCHAR(100) NOT NULL,"
            "  prefix VARCHAR(12) NOT NULL,"
            "  key_hash VARCHAR(64) NOT NULL,"
            "  last_used_at DATETIME NULL,"
            "  revoked_at DATETIME NULL,"
            "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,"
            "  INDEX idx_api_keys_hash (key_hash),"
            "  INDEX idx_api_keys_owner (owner_id)"
            ")")

    if not _table_exists(cur, "store_settings"):
        cur.execute(
            "CREATE TABLE store_settings ("
            "  owner_id INT PRIMARY KEY,"
            "  currency CHAR(3) NOT NULL DEFAULT 'IDR',"
            "  timezone VARCHAR(50) NOT NULL DEFAULT 'Asia/Jakarta'"
            ")")

    # --- new columns on existing tables ---
    if not _column_exists(cur, "orders", "raw_status"):
        cur.execute("ALTER TABLE orders ADD COLUMN raw_status VARCHAR(50) NULL")
    if not _column_exists(cur, "orders", "currency"):
        cur.execute("ALTER TABLE orders ADD COLUMN currency CHAR(3) NULL")

    # sku jadi nullable (produk impor tanpa SKU; match via name)
    cur.execute(
        "SELECT IS_NULLABLE AS n FROM information_schema.columns "
        "WHERE table_schema = DATABASE() AND table_name = 'products' "
        "AND column_name = 'sku'")
    row = cur.fetchone()
    if row and row["n"] == "NO":
        try:
            cur.execute("ALTER TABLE products MODIFY sku VARCHAR(50) NULL")
        except Exception:
            pass

    # email jadi nullable (buyers marketplace tanpa email; UNIQUE per-owner
    # sudah menjamin integritas untuk email non-NULL)
    cur.execute(
        "SELECT IS_NULLABLE AS n FROM information_schema.columns "
        "WHERE table_schema = DATABASE() AND table_name = 'customers' "
        "AND column_name = 'email'")
    row = cur.fetchone()
    if row and row["n"] == "NO":
        try:
            cur.execute("ALTER TABLE customers MODIFY email VARCHAR(150) NULL")
        except Exception:
            pass

    if not _column_exists(cur, "customers", "external_id"):
        cur.execute("ALTER TABLE customers ADD COLUMN external_id VARCHAR(100) NULL")
    if not _index_exists(cur, "customers", "idx_customers_external"):
        try:
            cur.execute(
                "CREATE INDEX idx_customers_external ON customers "
                "(owner_id, channel, external_id)")
        except Exception:
            pass  # index may exist under another name


def run_connector_migrations():
    """Entry point used at startup and lazily by endpoints."""
    with db() as conn:
        with conn.cursor() as cur:
            ensure_connector_tables(cur)
