"""Unit tests for marketplace import parser (dates, numbers, statuses, dedup keys)."""
import sys

sys.path.insert(0, ".")
from importer import (parse_number, parse_date, normalize_status,
                      read_report, auto_map_headers, detect_channel)
from datetime import datetime

PASS = 0
FAIL = []


def check(label, actual, expected):
    global PASS
    if actual == expected:
        PASS += 1
        print(f"  PASS {label}")
    else:
        FAIL.append(f"{label}: got {actual!r}, want {expected!r}")
        print(f"  FAIL {label}: got {actual!r}, want {expected!r}")


print("=== parse_number ===")
check("Rp 1.250.000", parse_number("Rp 1.250.000"), 1250000.0)
check("1,250,000.00", parse_number("1,250,000.00"), 1250000.0)
check("RM 12.50", parse_number("RM 12.50"), 12.5)
check("1250000", parse_number("1250000"), 1250000.0)
check("1.250,00", parse_number("1.250,00"), 1250.0)
check("1.250 (thousand dot)", parse_number("1.250"), 1250.0)
check("99.000", parse_number("99.000"), 99000.0)
check("empty", parse_number(""), None)
check("dash", parse_number("-"), None)
check("Rp 89.000", parse_number("Rp 89.000"), 89000.0)
check("12.5 real decimal", parse_number("12.5"), 12.5)

print("=== parse_date ===")
check("ISO", parse_date("2026-11-05 10:30:00"), datetime(2026, 11, 5, 10, 30, 0))
check("ISO tz", parse_date("2026-11-05 10:30:00+07:00"), datetime(2026, 11, 5, 10, 30, 0))
check("ISO Z", parse_date("2026-11-05T10:30:00Z"), datetime(2026, 11, 5, 10, 30, 0))
check("ISO ms", parse_date("2026-11-05 10:30:00.123"), datetime(2026, 11, 5, 10, 30, 0))
check("d/m/Y H:M:S", parse_date("05/11/2026 10:30:00"), datetime(2026, 11, 5, 10, 30, 0))
check("d/m/Y", parse_date("05/11/2026"), datetime(2026, 11, 5))
check("d-M-Y", parse_date("05-11-2026"), datetime(2026, 11, 5))
check("d Mon Y", parse_date("5 Nov 2026 10:30"), datetime(2026, 11, 5, 10, 30))
check("Mon d, Y", parse_date("Nov 5, 2026 10:30:00"), datetime(2026, 11, 5, 10, 30, 0))
check("(UTC+7) suffix", parse_date("2026-11-05 10:30:00 (UTC+7)"), datetime(2026, 11, 5, 10, 30))
check("invalid", parse_date("not a date"), None)
check("empty", parse_date(""), None)

print("=== normalize_status ===")
check("completed", normalize_status("COMPLETED"), "completed")
check("selesai", normalize_status("Selesai"), "completed")
check("to_ship", normalize_status("TO_SHIP"), "paid")
check("shipped", normalize_status("shipped"), "shipped")
check("sedang dikirim", normalize_status("SEDANG DIKIRIM"), "shipped")
check("unpaid", normalize_status("UNPAID"), "pending")
check("belum dibayar", normalize_status("Belum Dibayar"), "pending")
check("cancelled", normalize_status("ORDER_CANCELLED"), "cancelled")
check("dibatalkan", normalize_status("Dibatalkan"), "cancelled")
check("payment_confirmed", normalize_status("Payment Confirmed"), "paid")
check("pending passthrough", normalize_status("pending"), "pending")
check("unknown", normalize_status("weird status"), None)

print("=== read_report + auto_map (Shopee style) ===")
shopee_csv = (
    "Shopee Order Report\n"
    "No. Pesanan,Waktu Pesanan Dibuat,Username Pembeli,No. HP Pembeli,Nama Produk,"
    "Jumlah,Harga Satuan,Status Pesanan,SKU Induk\n"
    "ID2401,2026-11-05 10:30:00,budi_seller,0812345678,Face Serum 1,2,89000,SHIPPED,FS-001\n"
    "ID2402,2026-11-06 11:00:00,ayu_store,08999,Clay Mask,1,45000,COMPLETED,CM-001\n"
).encode("utf-8-sig")
headers, rows, channel, enc, delim = read_report(shopee_csv)
check("channel=shopee", channel, "shopee")
check("encoding utf-8-sig", enc, "utf-8-sig")
check("delimiter comma", delim, ",")
check("header preamble skipped", headers[0].lower().startswith("no. pesanan"), True)
check("2 data rows", len(rows), 2)
mapping = auto_map_headers(headers, "shopee")
check("order_id mapped", mapping.get("order_id"), 0)
check("date mapped", mapping.get("order_date"), 1)
check("status mapped", mapping.get("status"), 7)
check("sku mapped", mapping.get("sku"), 8)

print("=== read_report (Tokopedia style, semicolon, d-M-Y) ===")
tokopedia_csv = (
    "No. Invoice;Waktu Pembayaran;Nama Pembeli;Nama Produk;Qty;Harga Satuan;Status Pesanan;Kode Produk\n"
    "INV/001;05-11-2026 14:20;rina;Serum VC;1;150000;SHIPPED;SVC-1\n"
).encode("cp1252")
headers2, rows2, ch2, enc2, delim2 = read_report(tokopedia_csv)
check("tokopedia detected", ch2, "tokopedia")
check("semicolon delimiter", delim2, ";")
m2 = auto_map_headers(headers2, "tokopedia")
check("invoice mapped", m2.get("order_id"), 0)
check("qty mapped", m2.get("quantity"), 4)

print("=== detect_channel generic ===")
headers3, _, ch3, _, _ = read_report(b"Order No,Date,Customer,Email,Product,Qty,Price,Status\nA,2026-01-01,x,x,1,1,1,paid\n")
check("generic fallback", ch3 in ("generic", "lazada"), True)

print("=" * 50)
print(f"HASIL: {PASS} PASS, {len(FAIL)} FAIL")
if FAIL:
    for f in FAIL:
        print(" -", f)
    sys.exit(1)
print("SEMUA PARSER TEST LULUS")
