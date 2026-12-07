"""Generate seed.sql untuk SmartCommerce AI (Bagian 0).

Toko contoh: skincare. 30 produk, 50 pelanggan, 200 order + order_items,
plus segmentasi awal. Distribusi sengaja memicu gap: stok mati, best-seller
hampir habis, pelanggan tidak aktif >90 hari, repeat purchase rendah,
sebagian order cancelled.

Deterministik (seed=42) supaya semua member punya data yang sama.
Jalankan: python seed_generator.py  ->  seed.sql
"""
import random
from datetime import datetime, timedelta

random.seed(42)

CATEGORIES = ["Serum", "Sunscreen", "Moisturizer", "Cleanser", "Masker", "Toner"]
PRODUCT_NAMES = {
    "Serum": ["Vitamin C", "Niacinamide", "Hyaluronic", "Retinol", "Brightening"],
    "Sunscreen": ["SPF 50", "SPF 30", "Gel SPF 50", "Sunstick"],
    "Moisturizer": ["Gel Aloe", "Ceramide", "Night Cream", "Day Cream"],
    "Cleanser": ["Foam Gentle", "Oil Cleanser", "Micellar", "Balm Cleanser"],
    "Masker": ["Clay Mask", "Sheet Mask", "Sleeping Mask", "Peeling"],
    "Toner": ["Rosewater", "Exfoliating", "Calming", "Hydrating"],
}
CHANNELS = ["shopee", "tokopedia", "lazada", "manual"]
PRICE_BASE = {"Serum": 89000, "Sunscreen": 59000, "Moisturizer": 120000,
              "Cleanser": 75000, "Masker": 45000, "Toner": 65000}

NOW = datetime(2026, 12, 8, 9, 0, 0)

NAMES = ["Siti Aminah", "Budi Santoso", "Dewi Lestari", "Agus Pratama", "Rina Wulandari",
         "Joko Susilo", "Maya Putri", "Andi Wijaya", "Fitri Handayani", "Rudi Hartono",
         "Indah Permata", "Bayu Nugroho", "Lina Marlina", "Hendra Gunawan", "Tuti Sriwahyuni",
         "Dimas Prakoso", "Wulan Sari", "Fajar Ramadhan", "Nurul Hidayah", "Galih Permana",
         "Yuni Astuti", "Reza Fahlevi", "Mega Utami", "Doni Saputra", "Ayu Kartika",
         "Ilham Kurnia", "Sari Melati", "Bagas Wibowo", "Novita Sari", "Yoga Pratama",
         "Ratna Dewi", "Aldi Firmansyah", "Citra Ayu", "Eko Prasetyo", "Vina Anggraeni",
         "Hadi Purnomo", "Laras Ayuningtyas", "Bambang Sutrisno", "Melati Kusuma", "Arif Hidayat",
         "Desi Ratnasari", "Taufik Rahman", "Anisa Zahra", "Wisnu Aji", "Rani Oktaviani",
         "Gilang Saputra", "Mutia Ramadhani", "Aditya Kurniawan", "Putri Amelia", "Sandi Wijaya"]


def esc(s):
    return s.replace("'", "''")


def price_for(cat_name, idx):
    return PRICE_BASE[cat_name] + (idx % 5) * 5000


# ============================================================
# Produk: 6 kategori x nama dasar + tambahan sampai 30
# ============================================================
products = []
pid = 0
for cat_id, cat in enumerate(CATEGORIES, 1):
    for base in PRODUCT_NAMES[cat]:
        pid += 1
        products.append({"id": pid, "cat_id": cat_id, "cat": cat, "name": base})
while len(products) < 30:
    pid += 1
    products.append({"id": pid, "cat_id": 1, "cat": "Serum", "name": f"Serum Special {pid}"})
assert len(products) == 30, len(products)

# Kasus khusus untuk demo gap (cari id berdasarkan nama, bukan hardcode):
#   "Vitamin C": best-seller, stok hampir habis
#   "Clay Mask": dead stock — tidak pernah muncul di order
BEST_SELLER = next(p for p in products if p["name"] == "Vitamin C")
DEAD_STOCK = next(p for p in products if p["name"] == "Clay Mask")
SPECIAL_PRICE = {BEST_SELLER["id"]: 149000, DEAD_STOCK["id"]: 89000}
SPECIAL_STOCK = {BEST_SELLER["id"]: 3, DEAD_STOCK["id"]: 25}
DEAD_STOCK_IDS = {DEAD_STOCK["id"]}
BEST_SELLER_IDS = [BEST_SELLER["id"], 7, 15, 22, 28]

for p in products:
    p["price"] = SPECIAL_PRICE.get(p["id"], price_for(p["cat"], p["id"] - 1))
    p["stock"] = SPECIAL_STOCK.get(p["id"], random.randint(5, 80))

# ============================================================
# Pelanggan
# ============================================================
customers = []
for i, name in enumerate(NAMES, 1):
    first = name.split()[0].lower()
    customers.append({
        "id": i, "name": name, "email": f"{first}{i}@example.com",
        "phone": f"0812{300000000 + i * 137711:09d}",
        "address": f"Jl. Contoh No. {i}, Bandung",
        "channel": random.choice(CHANNELS),
    })

# 15 pelanggan "baru" (id 36-50): 8 tidak pernah order, 7 hanya order
# jauh di masa lalu (>90 hari) -> kumpulan "tidak aktif" lebih realistis
NEVER_ORDER = set(random.sample(range(36, 51), 8))

# ============================================================
# Order + item (200)
# ============================================================
active_pool = [c for c in customers if c["id"] not in NEVER_ORDER]
inactive_pool = [c for c in customers if c["id"] in NEVER_ORDER]
orderable_products = [p for p in products if p["id"] not in DEAD_STOCK_IDS]

orders, items = [], []
oid = 0
for _ in range(200):
    oid += 1
    r = random.random()
    if r < 0.60:                       # order baru (<= 30 hari)
        days_ago = random.randint(0, 29)
        cust = random.choice(active_pool[:30])
    elif r < 0.85:                     # 30-90 hari
        days_ago = random.randint(31, 89)
        cust = random.choice(active_pool[15:])
    else:                              # sangat lama (customer jadi tidak aktif)
        days_ago = random.randint(91, 150)
        cust = random.choice(active_pool[15:])
    created = NOW - timedelta(days=days_ago, hours=random.randint(0, 23))

    sr = random.random()
    if sr < 0.08:
        status = "cancelled"
    elif sr < 0.15:
        status = "pending"
    elif sr < 0.25:
        status = "paid"
    elif sr < 0.35:
        status = "shipped"
    else:
        status = "completed"

    n_items = random.choices([1, 2, 3], weights=[55, 35, 10])[0]
    chosen = random.choices(orderable_products, k=n_items)
    if random.random() < 0.40:         # bias ke best seller
        chosen[0] = random.choice(
            [p for p in products if p["id"] in BEST_SELLER_IDS])

    seen, uniq = set(), []
    for p in chosen:
        if p["id"] not in seen:
            seen.add(p["id"])
            uniq.append(p)

    total = 0
    for p in uniq:
        qty = random.choices([1, 2, 3], weights=[75, 20, 5])[0]
        total += qty * p["price"]
        items.append({"order_id": oid, "product_id": p["id"],
                      "qty": qty, "unit_price": p["price"]})

    orders.append({"id": oid, "customer_id": cust["id"], "channel": random.choice(CHANNELS),
                   "status": status, "total": total, "created": created})

# ============================================================
# Segmentasi awal (alur 4): aktif / tidak_aktif / baru / VIP
# ============================================================
last_order = {}
order_count, spent = {}, {}
for o in orders:
    if o["status"] == "cancelled":
        continue
    cid = o["customer_id"]
    last_order[cid] = max(last_order.get(cid, o["created"]), o["created"])
    order_count[cid] = order_count.get(cid, 0) + 1
    spent[cid] = spent.get(cid, 0) + o["total"]

seg_map_rows = []
seg_id = {"VIP": 1, "aktif": 2, "tidak_aktif": 3, "baru": 4}
seg_counts = {"VIP": 0, "aktif": 0, "tidak_aktif": 0, "baru": 0}
med_order = max(3, sorted(order_count.values())[len(order_count) // 2]) if order_count else 3
med_spent = sorted(spent.values())[len(spent) // 2] if spent else 0
for c in customers:
    cid = c["id"]
    n = order_count.get(cid, 0)
    last = last_order.get(cid)
    if n == 0:
        seg = "baru"
    elif last is not None and (NOW - last).days > 90:
        seg = "tidak_aktif"
    elif n >= 4 and spent.get(cid, 0) >= 1_000_000:
        seg = "VIP"
    elif last is not None and (NOW - last).days <= 30:
        seg = "aktif"
    else:
        seg = "tidak_aktif"
    seg_counts[seg] += 1
    seg_map_rows.append(f"  ({cid}, {seg_id[seg]})")

# ============================================================
# Tulis seed.sql
# ============================================================
lines = [
    "-- SmartCommerce AI — seed.sql (dibuat seed_generator.py, seed=42)",
    "-- Toko skincare contoh: 30 produk, 50 pelanggan, 200 order, segmentasi awal.",
    "-- Jalankan setelah schema.sql.",
    "USE smartcommerce;",
    "",
]

lines.append("INSERT INTO product_categories (id, name, description) VALUES")
lines.append(",\n".join(
    f"  ({i}, '{esc(c)}', 'Kategori {esc(c.lower())}')"
    for i, c in enumerate(CATEGORIES, 1)) + ";")

lines.append("")
lines.append("INSERT INTO products (id, category_id, sku, name, description, price, stock, is_active) VALUES")
rows = []
for idx, p in enumerate(products, 1):
    sku = f"SKN-{p['cat'][:3].upper()}-{idx:03d}"
    rows.append(f"  ({p['id']}, {p['cat_id']}, '{sku}', '{esc(p['name'])}', "
                f"'Produk {esc(p['name'])}', {p['price']}, {p['stock']}, 1)")
lines.append(",\n".join(rows) + ";")

lines.append("")
lines.append("INSERT INTO customers (id, name, email, phone, address, channel) VALUES")
lines.append(",\n".join(
    f"  ({c['id']}, '{esc(c['name'])}', '{c['email']}', '{c['phone']}', "
    f"'{esc(c['address'])}', '{c['channel']}')" for c in customers) + ";")

lines.append("")
lines.append("INSERT INTO orders (id, customer_id, channel, status, total, created_at, updated_at) VALUES")
lines.append(",\n".join(
    f"  ({o['id']}, {o['customer_id']}, '{o['channel']}', '{o['status']}', {o['total']}, "
    f"'{o['created'].strftime('%Y-%m-%d %H:%M:%S')}', "
    f"'{o['created'].strftime('%Y-%m-%d %H:%M:%S')}')" for o in orders) + ";")

lines.append("")
lines.append("INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES")
lines.append(",\n".join(
    f"  ({it['order_id']}, {it['product_id']}, {it['qty']}, {it['unit_price']})"
    for it in items) + ";")

lines.append("")
lines.append("-- Segmentasi awal (alur 4). Bisa dihitung ulang: POST /segments/recalculate.")
lines.append("INSERT INTO customer_segment_map (customer_id, segment_id) VALUES")
lines.append(",\n".join(seg_map_rows) + ";")

with open("seed.sql", "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")

completed = [o for o in orders if o["status"] == "completed"]
revenue = sum(o["total"] for o in completed)
repeat = sum(1 for n in order_count.values() if n > 1)
inactive = seg_counts["tidak_aktif"]
print(f"produk: {len(products)}, pelanggan: {len(customers)}, order: {len(orders)}, item: {len(items)}")
print(f"revenue (completed only): {revenue:,.0f}")
print(f"segmen: {seg_counts}")
print(f"repeat customers: {repeat}/{len(order_count)}, inactive >90d: {inactive}")
print(f"best seller: id {BEST_SELLER['id']} {BEST_SELLER['name']} "
      f"(stok {BEST_SELLER['stock']}), dead stock: id {DEAD_STOCK['id']} "
      f"{DEAD_STOCK['name']} (stok {DEAD_STOCK['stock']})")
