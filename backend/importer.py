"""Parsing & normalization helpers for marketplace order report imports.

Handles real Shopee/Tokopedia/Lazada seller-center style CSV exports:
- encoding detection (utf-8-sig, cp1252, latin-1 fallback)
- delimiter detection (comma / semicolon / tab)
- header row detection (skips preamble lines)
- header synonym matching per channel
- marketplace status normalization
- multi-format date & number parsing (Rp 1.250.000 / 1,250,000.00 / RM 12.50)
"""
import csv
import io
import re
from datetime import datetime

# ---------------------------------------------------------------------------
# Header synonyms per channel. Values are the canonical field names.
# Canonical fields: order_id, order_date, customer_name, customer_email,
# customer_phone, sku, product_name, quantity, unit_price, status.
# ---------------------------------------------------------------------------
HEADER_SYNONYMS = {
    "shopee": {
        "order_id": ["order id", "no. pesanan", "nomor pesanan", "pesanan no", "order no", "no. order"],
        "order_date": ["waktu pesanan dibuat", "order created time", "waktu pesanan", "created time",
                       "tanggal pesanan", "order time", "waktu pembuatan pesanan"],
        "customer_name": ["username pembeli", "buyer username", "nama pembeli", "buyer name",
                          "nama pembeli (username)", "customer name"],
        "customer_email": ["email pembeli", "buyer email", "email"],
        "customer_phone": ["no. hp pembeli", "buyer phone", "nomor telepon pembeli", "phone",
                           "no. telp pembeli", "contact"],
        "sku": ["sku induk", "parent sku", "variation sku", "sku", "nomor varian", "no. varian",
                "item varian id"],
        "product_name": ["nama produk", "product name", "nama produk variation", "nama variasi",
                         "item name", "nama item"],
        "quantity": ["jumlah", "qty", "quantity", "jumlah barang", "qty dibeli"],
        "unit_price": ["harga asli", "original price", "harga", "price", "harga satuan",
                       "harga per unit", "deal price", "harga promo"],
        "status": ["status pesanan", "order status", "status"],
    },
    "tokopedia": {
        "order_id": ["no. invoice", "nomor invoice", "invoice", "order id", "no. pesanan",
                     "nomor pesanan", "orderid"],
        "order_date": ["waktu pembayaran", "payment time", "tanggal pembayaran", "created",
                       "waktu order", "waktu transaksi", "order date", "tanggal order",
                       "created time", "waktu pembuatan invoice"],
        "customer_name": ["nama pembeli", "buyer name", "customer name", "nama penerima"],
        "customer_email": ["email pembeli", "buyer email", "email"],
        "customer_phone": ["no. telp", "phone", "nomor telepon", "buyer phone", "no hp",
                           "nomor hp pembeli"],
        "sku": ["sku", "product sku", "kode produk", "nomor sku", "sku id"],
        "product_name": ["nama produk", "product name", "nama produk Tokopedia"],
        "quantity": ["qty", "quantity", "jumlah", "jumlah dibeli"],
        "unit_price": ["harga satuan", "unit price", "harga", "price", "harga produk"],
        "status": ["status pesanan", "order status", "status", "status pembayaran"],
    },
    "lazada": {
        "order_id": ["order no", "order number", "no. pesanan", "nomor pesanan", "order id",
                     "lazada id", "order item id"],
        "order_date": ["created at", "waktu pesanan", "order created", "created time",
                       "tanggal pesanan", "order date", " waktu pesanan dibuat"],
        "customer_name": ["customer name", "nama pembeli", "buyer name", "warranty name",
                          "nama pelanggan"],
        "customer_email": ["customer email", "email pembeli", "email"],
        "customer_phone": ["contact phone number", "no. telepon pembeli", "phone", "buyer phone",
                           "contact"],
        "sku": ["seller sku", "sku id", "sku", "kode sku penjual", "item sku"],
        "product_name": ["product name", "nama produk", "item name", "nama item"],
        "quantity": ["qty", "quantity", "jumlah"],
        "unit_price": ["unit price", "harga satuan", "item price", "price", "harga"],
        "status": ["order status", "status pesanan", "status", "fulfillment status"],
    },
    "generic": {
        "order_id": ["order id", "order no", "no. pesanan", "nomor pesanan", "invoice",
                     "no. invoice", "reference", "order_ref"],
        "order_date": ["date", "tanggal", "order date", "created", "created at",
                       "waktu pesanan", "order time"],
        "customer_name": ["customer", "customer name", "nama pembeli", "buyer", "buyer name",
                          "nama pelanggan", "name"],
        "customer_email": ["email", "customer email", "email pembeli", "buyer email"],
        "customer_phone": ["phone", "tel", "telp", "telepon", "hp", "no hp", "contact",
                           "no. telp pembeli"],
        "sku": ["sku", "code", "kode", "item code", "product code", "sku id"],
        "product_name": ["product", "product name", "nama produk", "item", "item name",
                         "nama item", "description"],
        "quantity": ["qty", "quantity", "jumlah", "count"],
        "unit_price": ["price", "harga", "unit price", "harga satuan", "amount", "nilai"],
        "status": ["status", "order status", "status pesanan", "state"],
    },
}

# marketplace status -> our canonical statuses
STATUS_MAP = {
    # shopee
    "completed": "completed", "selesai": "completed", "to_ship": "paid", "siap dikirim": "paid",
    "shipped": "shipped", "dikirim": "shipped", "in_transit": "shipped", "sedang dikirim": "shipped",
    "to_deliver": "shipped", "delivered": "completed", "terkirim": "completed",
    "unpaid": "pending", "belum dibayar": "pending", "pending": "pending",
    "menunggu pembayaran": "pending", "awaiting payment": "pending",
    "cancelled": "cancelled", "canceled": "cancelled", "dibatalkan": "cancelled",
    "cancel": "cancelled", "cancelled_by_seller": "cancelled", "cancelled_by_buyer": "cancelled",
    "cancellation": "cancelled", "return_refund": "cancelled", "returned": "cancelled",
    # tokopedia
    "paid": "paid", "sudah dibayar": "paid", "payment_confirmed": "paid",
    "payment confirmed": "paid", "delivered": "completed", "selesai (completed)": "completed",
    "dikomplain": "completed", "invoice completed": "completed",
    # lazada
    "delivered": "completed", " delivered": "completed", "shipped_out_for_delivery": "shipped",
    "packed": "paid", "ready_to_ship": "paid", "failed_delivery": "cancelled",
    "rejected_by_customer": "cancelled", "cancellation requested": "cancelled",
}
# plain pass-through for exact canonical values
VALID_STATUSES = {"pending", "paid", "shipped", "completed", "cancelled"}

MAX_FILE_BYTES = 5 * 1024 * 1024   # 5 MB
MAX_ROWS = 20000


def normalize_status(raw: str) -> str | None:
    if not raw:
        return None
    key = raw.strip().lower().replace("-", "_").replace(" ", "_")
    for k, v in STATUS_MAP.items():
        if key == k or key == k.replace(" ", "_") or raw.strip().lower() == k:
            return v
    direct = raw.strip().lower()
    if direct in VALID_STATUSES:
        return direct
    # partial matches (e.g. "ORDER_CANCELLED", "order completed (x)")
    for k, v in STATUS_MAP.items():
        if k in direct:
            return v
    return None


def parse_number(raw) -> float | None:
    """Parse 'Rp 1.250.000', '1,250,000.00', 'RM 12.50', '1250000', '1.250,00'."""
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s.lower() in ("-", "n/a", "na", "null"):
        return None
    s = re.sub(r"(?i)(rp|rm|myr|idr|usd|\$)\s*", "", s).strip()
    s = s.replace("\u00a0", "").replace(" ", "")
    has_dot = "." in s
    has_comma = "," in s
    if has_dot and has_comma:
        if s.rfind(",") > s.rfind("."):     # 1.250.000,00 (EU style)
            s = s.replace(".", "").replace(",", ".")
        else:                                 # 1,250,000.00 (US style)
            s = s.replace(",", "")
    elif has_comma:                          # could be 1.250,00 OR 1,250,000
        parts = s.split(",")
        if len(parts) == 2 and len(parts[1]) != 3:
            s = s.replace(",", ".")           # 1250,00 -> 1250.00
        else:
            s = s.replace(",", "")
    elif has_dot:
        parts = s.split(".")
        # 1.250.000 (thousand dots) — every group after first is exactly 3 digits
        if len(parts) > 2 or (len(parts) == 2 and len(parts[1]) == 3 and "." in str(raw)):
            # ambiguous '1.250' — treat as 1250 (no decimals in marketplace prices mostly)
            if len(parts) == 2 and len(parts[1]) == 3:
                s = s.replace(".", "")
            elif len(parts) > 2:
                s = s.replace(".", "")
    try:
        return float(s)
    except ValueError:
        return None


DATE_FORMATS = [
    "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d",
    "%Y/%m/%d %H:%M:%S", "%Y/%m/%d %H:%M", "%Y/%m/%d",
    "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%d/%m/%Y",
    "%d-%m-%Y %H:%M:%S", "%d-%m-%Y %H:%M", "%d-%m-%Y",
    "%d/%m/%y %H:%M", "%d/%m/%y",
    "%d %b %Y %H:%M:%S", "%d %b %Y %H:%M", "%d %b %Y",
    "%d %B %Y %H:%M:%S", "%d %B %Y %H:%M", "%d %B %Y",
    "%b %d, %Y %H:%M:%S", "%b %d, %Y",
    "%m/%d/%Y %H:%M:%S", "%m/%d/%Y",
]


def parse_date(raw) -> datetime | None:
    if not raw:
        return None
    s = str(raw).strip()
    # ISO with timezone — strip tz for storage (+07:00 / +0700 / +07 only;
    # never strip a 4-digit year like '-2026')
    s = re.sub(r"(\+\d{2}:?\d{2}|-\d{2}:\d{2})(?=\s*$)", "", s).strip()
    s = re.sub(r"Z$", "", s).strip()
    # strip (UTC+7) style suffixes
    s = re.sub(r"\(.*?\)\s*$", "", s).strip()
    # milliseconds like 2026-01-05 10:20:30.123
    s = re.sub(r"\.\d{1,6}$", "", s).strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def detect_encoding(raw_bytes: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            raw_bytes.decode(enc)
            return enc
        except (UnicodeDecodeError, LookupError):
            continue
    return "latin-1"


def detect_delimiter(text: str) -> str:
    first_lines = [l for l in text.splitlines()[:5] if l.strip()]
    best, best_count = ",", -1
    for d in (",", ";", "\t"):
        count = sum(l.count(d) for l in first_lines)
        if count > best_count:
            best, best_count = d, count
    return best


def sniff_header_index(reader_lines: list[str], delimiter: str) -> int:
    """Find the row that looks like a header: mostly non-numeric text cells,
    preferring rows with more columns (single-cell title lines lose)."""
    best_idx, best_key = 0, (-1, -1)
    for i, line in enumerate(reader_lines[:20]):
        if not line.strip():
            continue
        cells = [c.strip() for c in line.split(delimiter)]
        text_cells = sum(1 for c in cells if c and not re.fullmatch(r"[-+0-9.,\s]+", c))
        score = text_cells / max(len(cells), 1)
        key = (1 if score >= 0.5 else 0, len(cells) if score >= 0.5 else 0)
        if key > best_key:
            best_idx, best_key = i, key
    return best_idx


def _norm_header(h: str) -> str:
    return re.sub(r"\s+", " ", h.strip().lower().lstrip("\ufeff"))


def auto_map_headers(headers: list[str], channel: str) -> dict:
    """Map canonical field -> column index using per-channel synonyms.
    Returns {field: index} for fields found."""
    synonyms = HEADER_SYNONYMS.get(channel, HEADER_SYNONYMS["generic"])
    normed = [_norm_header(h) for h in headers]
    mapping: dict[str, int] = {}
    for field, syns in synonyms.items():
        if field in mapping:
            continue
        # exact synonym match first
        for syn in syns:
            if syn in normed:
                mapping[field] = normed.index(syn)
                break
        if field in mapping:
            continue
        # contains-match (headers often have extra suffixes)
        for syn in syns:
            for i, nh in enumerate(normed):
                if i in mapping.values():
                    continue
                if syn in nh or nh in syn:
                    mapping[field] = i
                    break
            if field in mapping:
                break
    return mapping


def detect_channel(headers: list[str]) -> str:
    """Guess channel from header vocabulary."""
    normed = " ".join(_norm_header(h) for h in headers)
    scores = {}
    for channel, syns in HEADER_SYNONYMS.items():
        score = sum(1 for field, ss in syns.items() for s in ss if s in normed)
        scores[channel] = score
    best = max(scores, key=scores.get)
    return best if scores[best] > 0 else "generic"


def _read_xlsx(raw_bytes: bytes):
    """Convert first sheet of an XLSX file to (headers, rows) as strings.
    Uses openpyxl read_only mode (streaming, low memory)."""
    from io import BytesIO
    import openpyxl
    wb = openpyxl.load_workbook(BytesIO(raw_bytes), read_only=True, data_only=True)
    ws = wb.active
    all_rows = []
    for row in ws.iter_rows(values_only=True):
        all_rows.append(["" if v is None else str(v).strip() for v in row])
    wb.close()
    if not all_rows:
        return [], []
    # apply the same header sniffing as CSV: find best header row
    best_idx, best_key = 0, (-1, -1)
    for i, cells in enumerate(all_rows[:20]):
        if not any(c for c in cells):
            continue
        text_cells = sum(1 for c in cells if c and not re.fullmatch(r"[-+0-9.,\s]+", c))
        score = text_cells / max(len(cells), 1)
        key = (1 if score >= 0.5 else 0, len(cells) if score >= 0.5 else 0)
        if key > best_key:
            best_idx, best_key = i, key
    headers = all_rows[best_idx]
    data_rows = [r for r in all_rows[best_idx + 1:] if any(c for c in r)]
    return headers, data_rows


def read_report(raw_bytes: bytes):
    """Decode + split a CSV or XLSX report. Returns (headers, rows, channel_guess,
    encoding, delimiter). rows are list[list[str]] without the header row."""
    # XLSX magic: PK (zip container)
    if raw_bytes[:4] == b"PK":
        headers, rows = _read_xlsx(raw_bytes)
        channel_guess = detect_channel(headers)
        return headers, rows, channel_guess, "xlsx", ","
    encoding = detect_encoding(raw_bytes)
    text = raw_bytes.decode(encoding, errors="replace")
    # normalize CRLF
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    delimiter = detect_delimiter(text)
    lines = [l for l in text.split("\n") if l.strip()]
    if not lines:
        return [], [], "generic", encoding, delimiter
    header_idx = sniff_header_index(lines, delimiter)
    header_line = lines[header_idx]
    data_lines = lines[header_idx + 1:]
    rows = list(csv.reader(io.StringIO("\n".join(data_lines)), delimiter=delimiter))
    # split header with the same reader to handle quoted cells
    headers = next(csv.reader(io.StringIO(header_line), delimiter=delimiter))
    channel_guess = detect_channel(headers)
    return headers, rows, channel_guess, encoding, delimiter
