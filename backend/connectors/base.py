"""Connector framework base — canonical order model + connector interface.

Fase 1 fondasi. Setiap konektor (Shopee, WooCommerce, Shopify, ...) menghasilkan
NormalizedOrder sehingga satu pipeline ingest menangani semua platform.

Maturity ladder:
- planned: stub katalog saja, belum ada implementasi
- beta:   implementasi ada tapi belum teruji dengan akun/sandbox nyata
- live:   order nyata masuk end-to-end + status berubah terdeteksi + refresh
          token teruji + fixture respons nyata tersimpan (Definition of Live)
"""
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field


class OrderStatus(str, Enum):
    pending = "pending"
    paid = "paid"
    shipped = "shipped"
    completed = "completed"
    cancelled = "cancelled"


class OrderItem(BaseModel):
    sku: str | None = None
    name: str = ""
    quantity: int = Field(ge=1)
    unit_price: float | None = None
    discount: float | None = None


class BuyerInfo(BaseModel):
    external_id: str | None = None
    name: str | None = None
    email: str | None = None
    phone: str | None = None


class NormalizedOrder(BaseModel):
    """Kanonik lintas platform. Semua datetime UTC (naive)."""
    external_order_id: str = Field(min_length=1, max_length=100)
    channel: str = Field(max_length=20)
    created_at: datetime | None = None
    updated_at: datetime | None = None
    status: OrderStatus
    raw_status: str | None = Field(default=None, max_length=50)
    currency: str | None = Field(default=None, max_length=3)
    items: list[OrderItem] = Field(default_factory=list, min_length=1)
    shipping_fee: float | None = None
    discount_total: float | None = None
    total_paid: float | None = None
    buyer: BuyerInfo = Field(default_factory=BuyerInfo)


class Connector:
    """Interface yang wajib diimplementasi tiap konektor.

    auth_type: oauth2 | api_key | ingest | file
    max_window_days: jendela maksimum yang boleh diminta per fetch (Shopee 15,
    WooCommerce 90 dsb. — sync engine memecah rentang backfill ke jendela ini).
    """
    platform: str = ""
    auth_type: str = "oauth2"
    maturity: str = "planned"   # planned | beta | live
    display_name: str = ""
    description: str = ""
    max_window_days: int = 90
    setup_hint: str = ""

    def test_connection(self, credentials: dict) -> tuple[bool, str]:
        raise NotImplementedError

    def fetch_orders(self, credentials: dict, since: datetime,
                     until: datetime, cursor: str | None = None
                     ) -> tuple[list[NormalizedOrder], str | None, bool]:
        """Return (orders, next_cursor, has_more). Status auth gagal lewat
        ConnectorAuthError agar sync engine menandai needs_reauth."""
        raise NotImplementedError

    def refresh_credentials(self, credentials: dict) -> dict | None:
        """Return credentials baru, atau None bila tidak perlu refresh."""
        return None


class ConnectorAuthError(Exception):
    """Dilempar fetch_orders bila token expired/invalid — koneksi
    di-set needs_reauth dan sync berhenti."""
