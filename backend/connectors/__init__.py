"""Connector registry — katalog semua platform yang didukung.

Fase 1: hanya registry + metadata. Implementasi konektor datang di fase
berikutnya (Fase 2: WooCommerce, Shopify; Fase 3: Shopee, Lazada, TikTok).
Maturity jujur: belum ada yang live — semua planned/beta sampai Definition
of Live terpenuhi dengan akun nyata/sandbox.
"""

REGISTRY: dict[str, dict] = {
    "woocommerce": {
        "platform": "woocommerce", "display_name": "WooCommerce",
        "auth_type": "api_key",
        "maturity": "planned",   # naik ke beta/live di Fase 2
        "description": "Connect via store URL + REST API key (read-only orders).",
        "max_window_days": 90,
        "setup_hint": "Fase 2: WooCommerce > Settings > Advanced > REST API > "
                      "create key with Read permission.",
    },
    "shopify": {
        "platform": "shopify", "display_name": "Shopify",
        "auth_type": "oauth2",
        "maturity": "planned",   # Fase 2, GraphQL Admin API
        "description": "Connect via Admin API access token (custom app).",
        "max_window_days": 60,
        "setup_hint": "Fase 2: create a custom app with read_orders scope.",
    },
    "shopee": {
        "platform": "shopee", "display_name": "Shopee",
        "auth_type": "oauth2",
        "maturity": "planned",   # Fase 3, Open Platform v2 — needs app approval
        "description": "Shopee Open Platform v2 (requires approved partner app).",
        "max_window_days": 15,
        "setup_hint": "Fase 3: register at open.shopee.com, get partner_id + "
                      "partner_key after review.",
    },
    "lazada": {
        "platform": "lazada", "display_name": "Lazada",
        "auth_type": "oauth2",
        "maturity": "planned",
        "description": "Lazada Open Platform (separate developer account, needs approval).",
        "max_window_days": 30,
        "setup_hint": "Fase 3: register at open.lazada.com.",
    },
    "tiktok": {
        "platform": "tiktok", "display_name": "TikTok Shop",
        "auth_type": "oauth2",
        "maturity": "planned",
        "description": "TikTok Shop via Open API (Tokopedia Seller API legacy is deprecated).",
        "max_window_days": 30,
        "setup_hint": "Fase 3: register as TikTok Shop developer.",
    },
    # ingest = jalur masuk universal tanpa konektor: API key + POST /api/v1/ingest
    "developer-api": {
        "platform": "developer-api", "display_name": "Developer API",
        "auth_type": "api_key",
        "maturity": "live",   # jalur ingest sendiri kita — berfungsi penuh di Fase 1
        "description": "Push orders from ANY system (Zapier, Make, n8n, your own "
                       "script) via a simple REST API.",
        "max_window_days": 0,
        "setup_hint": "Create an API key below, then POST to /api/v1/ingest/orders.",
    },
    # file = impor manual CSV/XLSX (sudah live sejak fitur import wizard)
    "file-import": {
        "platform": "file-import", "display_name": "File import",
        "auth_type": "file",
        "maturity": "live",
        "description": "Import CSV/XLSX order reports (Shopee/Tokopedia/Lazada "
                       "seller-center exports) via the wizard.",
        "max_window_days": 0,
        "setup_hint": "Go to Orders > Import CSV.",
    },
}


def get_connector_meta(platform: str) -> dict | None:
    return REGISTRY.get(platform)


def catalog() -> list[dict]:
    return list(REGISTRY.values())
