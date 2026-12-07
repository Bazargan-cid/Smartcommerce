"""Perhitungan metrik bersama untuk M3 (analytics) dan M4 (deteksi gap).

Satu sumber kebenaran untuk semua angka — dipakai /analytics/metrics
dan /insights/analyze supaya definisinya tidak pernah beda.

Definisi (diperbaiki dari versi awal):
- Pelanggan tidak aktif: pernah punya order dan order terakhir > 90 hari.
  Pelanggan yang belum pernah order masuk segmen "baru", bukan tidak aktif.
- Stok mati: produk berstok dan aktif yang tidak punya order non-cancelled
  dalam jendela `days` hari.
- Repeat purchase: hanya order non-cancelled.
- Semua aturan jendela 30 hari memakai parameter `days` yang sama.
"""
from datetime import datetime, timedelta

# Ambang deteksi gap dan segmen — satu tempat agar mudah diubah.
THRESHOLDS = {
    "days": 30,                    # jendela default analisis
    "active_days": 30,             # segmen aktif: order dalam N hari
    "inactive_days": 90,           # segmen / gap tidak aktif: > N hari tanpa order
    "vip_min_orders": 4,           # segmen VIP: minimal order
    "vip_min_spent": 1_000_000,    # segmen VIP: minimal total belanja
    "low_stock": 5,                # best-seller hampir habis: stok <= N
    "repeat_rate": 0.5,            # gap repeat purchase: rate < N
    "cancelled_rate": 0.05,        # gap pembatalan: rate > N
    "revenue_decline": 0.8,        # gap revenue turun: current < prev * N
    "concentration": 0.5,          # gap konsentrasi: top-5 pelanggan > N dari revenue
    "dead_stock_max": 5,           # maksimum produk dalam satu gap dead_stock
}

# Prioritas gap:
# high   = langsung berdampak ke uang (stok terlaris habis, revenue turun,
#          pendapatan terkonsentrasi, stok mati bernilai besar)
# medium = peluang pertumbuhan (pelanggan tidak aktif, repeat rendah, pembatalan)
# low    = sinyal lemah


def compute_metrics(cur, days: int = THRESHOLDS["days"], owner: int | None = None) -> dict:
    """Semua metrik dihitung di sini. `cur` = cursor pymysql aktif."""
    t = THRESHOLDS
    now = datetime.now()
    win = f"NOW() - INTERVAL {int(days)} DAY"
    own = f" AND owner_id = {int(owner)}" if owner else ""

    # --- Revenue jendela ini vs jendela sebelumnya (completed saja) ---
    cur.execute(
        f"SELECT COALESCE(SUM(total),0) AS r, COUNT(*) AS n FROM orders "
        f"WHERE status='completed' AND created_at >= {win}{own}")
    row = cur.fetchone()
    revenue, orders_count = float(row["r"]), row["n"]
    cur.execute(
        f"SELECT COALESCE(SUM(total),0) AS r FROM orders WHERE status='completed' "
        f"AND created_at >= NOW() - INTERVAL {int(days) * 2} DAY AND created_at < {win}{own}")
    prev_rev = float(cur.fetchone()["r"])

    # --- Pembatalan & AOV ---
    cur.execute(f"SELECT COUNT(*) AS n FROM orders WHERE created_at >= {win}{own}")
    orders_all = cur.fetchone()["n"]
    cur.execute(
        f"SELECT COUNT(*) AS n FROM orders WHERE status='cancelled' AND created_at >= {win}{own}")
    cancelled = cur.fetchone()["n"]

    # --- Repeat purchase: hanya order non-cancelled ---
    cur.execute(
        "SELECT COUNT(*) AS total, SUM(CASE WHEN n > 1 THEN 1 ELSE 0 END) AS repeat_n "
        "FROM (SELECT customer_id, COUNT(*) AS n FROM orders "
        "      WHERE status != 'cancelled' GROUP BY customer_id) t")
    rp = cur.fetchone()
    repeat_rate = float(rp["repeat_n"] or 0) / rp["total"] if rp["total"] else 0.0

    # --- Stok mati: abaikan order cancelled saat menentukan "laku" ---
    cur.execute(
        f"SELECT p.id AS product_id, p.name AS product_name, p.stock, p.price "
        f"FROM products p WHERE p.stock > 0 AND p.is_active = 1 "
        f"AND p.owner_id {'= ' + str(int(owner)) if owner else 'IS NOT NULL'} "
        f"AND p.id NOT IN ("
        f"  SELECT DISTINCT oi.product_id FROM order_items oi "
        f"  JOIN orders o ON o.id = oi.order_id AND o.status != 'cancelled' "
        f"  WHERE o.created_at >= {win}) "
        f"ORDER BY p.stock * p.price DESC")
    dead_stock = cur.fetchall()

    # --- Best seller hampir habis (non-cancelled) ---
    cur.execute(
        f"SELECT t.product_id, p.name AS product_name, t.sold, p.stock, p.price "
        f"FROM (SELECT oi.product_id, SUM(oi.quantity) AS sold FROM order_items oi "
        f"      JOIN orders o ON o.id = oi.order_id AND o.status = 'completed' "
        f"      WHERE o.created_at >= {win} GROUP BY oi.product_id) t "
        f"JOIN products p ON p.id = t.product_id "
        f"WHERE p.stock <= {t['low_stock']} AND p.owner_id "
        f"{'= ' + str(int(owner)) if owner else 'IS NOT NULL'} ORDER BY t.sold DESC LIMIT 10")
    low_stock = cur.fetchall()

    # --- Pelanggan tidak aktif: pernah order, terakhir > 90 hari ---
    cur.execute(
        f"SELECT COUNT(*) AS n FROM ("
        f"  SELECT customer_id, MAX(created_at) AS last_order FROM orders "
        f"  WHERE status != 'cancelled'{own} GROUP BY customer_id) s "
        f"WHERE last_order < NOW() - INTERVAL {t['inactive_days']} DAY")
    inactive = cur.fetchone()["n"]

    # --- Konsentrasi revenue pada 5 pelanggan teratas ---
    cur.execute(
        f"SELECT COALESCE(SUM(total),0) AS total_rev FROM orders "
        f"WHERE status='completed'{own}")
    total_rev = float(cur.fetchone()["total_rev"])
    cur.execute(
        "SELECT COALESCE(SUM(o.total),0) AS top_rev FROM ("
        "  SELECT customer_id, SUM(total) AS total FROM orders WHERE status='completed' "
        "  GROUP BY customer_id ORDER BY total DESC LIMIT 5) o")
    top_rev = float(cur.fetchone()["top_rev"])

    return {
        "revenue_current": revenue,
        "revenue_previous": prev_rev,
        "orders_count": orders_count,
        "orders_all": orders_all,
        "avg_order_value": round(revenue / orders_count, 2) if orders_count else 0.0,
        "cancelled_count": cancelled,
        "cancelled_rate": round(cancelled / orders_all, 2) if orders_all else 0.0,
        "repeat_purchase_rate": round(repeat_rate, 2),
        "dead_stock": dead_stock,
        "dead_stock_total": len(dead_stock),
        "best_sellers_low_stock": low_stock,
        "inactive_customers": inactive,
        "revenue_total": total_rev,
        "top_customer_concentration": round(top_rev / total_rev, 2) if total_rev else 0.0,
    }


def recalc_segments(cur, owner: int | None = None):
    """Hitung ulang segmen semua pelanggan. Dipakai /segments/recalculate
    dan setelah impor order. ID segmen dicari berdasarkan nama, bukan tetap."""
    t = THRESHOLDS
    cur.execute("SELECT id, name FROM customer_segments")
    seg_by_name = {r["name"]: r["id"] for r in cur.fetchall()}

    own = f" AND o.owner_id = {int(owner)}" if owner else ""
    cur.execute(
        f"SELECT c.id, "
        f"  COUNT(CASE WHEN o.status != 'cancelled' THEN 1 END) AS orders_count, "
        f"  COALESCE(SUM(CASE WHEN o.status = 'completed' THEN o.total END), 0) AS spent, "
        f"  MAX(o.created_at) AS last_order "
        f"FROM customers c LEFT JOIN orders o "
        f"  ON o.customer_id = c.id{' AND o.owner_id = ' + str(int(owner)) if owner else ''} "
        f"{'WHERE c.owner_id = ' + str(int(owner)) if owner else ''} GROUP BY c.id")
    stats = cur.fetchall()

    cur.execute("DELETE FROM customer_segment_map")
    assigned = {"VIP": 0, "aktif": 0, "tidak_aktif": 0, "baru": 0}
    now = datetime.now()
    for s in stats:
        n = s["orders_count"] or 0
        last = s["last_order"]
        days_since = (now - last).days if last else None
        if n == 0:
            seg = "baru"
        elif days_since is not None and days_since > t["inactive_days"]:
            seg = "tidak_aktif"
        elif n >= t["vip_min_orders"] and s["spent"] >= t["vip_min_spent"]:
            seg = "VIP"
        elif days_since is not None and days_since <= t["active_days"]:
            seg = "aktif"
        else:
            seg = "tidak_aktif"
        assigned[seg] += 1
        cur.execute(
            "INSERT INTO customer_segment_map (customer_id, segment_id) VALUES (%s, %s)",
            (s["id"], seg_by_name[seg]))
    return assigned


def analytics_summary_data(cur, days: int | str, channel: str | None, owner: int | None = None) -> dict:
    """Ringkasan dashboard untuk /analytics/summary.
    days: 7/30/90 atau 'all'. channel: kosong = semua."""
    t = THRESHOLDS
    ch = f"AND o.channel = '{channel}'" if channel else ""
    own = f" AND o.owner_id = {int(owner)}" if owner else ""
    if days == "all":
        win = "1=1"
        win_prev = "1=0"  # tidak ada periode sebelumnya
    else:
        d = int(days)
        win = f"o.created_at >= NOW() - INTERVAL {d} DAY"
        win_prev = (f"o.created_at >= NOW() - INTERVAL {d * 2} DAY "
                    f"AND o.created_at < NOW() - INTERVAL {d} DAY")

    cur.execute(
        f"SELECT COALESCE(SUM(o.total),0) AS revenue, COUNT(*) AS orders_count, "
        f"COALESCE(AVG(o.total),0) AS aov FROM orders o "
        f"WHERE o.status='completed' AND {win} {ch}{own}")
    row = cur.fetchone()
    cur.execute(
        f"SELECT COALESCE(SUM(o.total),0) AS r FROM orders o "
        f"WHERE o.status='completed' AND {win_prev} {ch}{own}")
    prev = float(cur.fetchone()["r"])

    own_simple = f" WHERE owner_id = {int(owner)}" if owner else ""
    cur.execute(f"SELECT COUNT(*) AS n FROM customers{own_simple}")
    customers_n = cur.fetchone()["n"]
    cur.execute(f"SELECT COUNT(*) AS n FROM products{own_simple}")
    products_n = cur.fetchone()["n"]

    cancelled_cond = "o.status='cancelled'" if days != "all" else "o.status='cancelled'"
    if days == "all":
        cw = "1=1"
    else:
        cw = f"o.created_at >= NOW() - INTERVAL {int(days)} DAY"
    cur.execute(f"SELECT COUNT(*) AS n FROM orders o WHERE {cancelled_cond} AND {cw} {ch}{own}")
    cancelled_n = cur.fetchone()["n"]

    if days == "all":
        period = {"from": None, "to": datetime.now().date().isoformat(), "days": "all"}
    else:
        period = {
            "from": (datetime.now() - timedelta(days=int(days))).date().isoformat(),
            "to": datetime.now().date().isoformat(),
            "days": int(days),
        }
    return {
        "revenue": float(row["revenue"]),
        "revenue_previous": prev,
        "orders_count": row["orders_count"],
        "avg_order_value": round(float(row["aov"]), 2),
        "cancelled_count": cancelled_n,
        "customers_count": customers_n,
        "products_count": products_n,
        "period": period,
    }


def by_channel_data(cur, days: int, owner: int | None = None) -> list:
    win = f"o.created_at >= NOW() - INTERVAL {int(days)} DAY"
    own = f" AND o.owner_id = {int(owner)}" if owner else ""
    cur.execute(
        f"SELECT o.channel, COALESCE(SUM(o.total),0) AS revenue, COUNT(*) AS orders "
        f"FROM orders o WHERE o.status='completed' AND {win}{own} "
        f"GROUP BY o.channel ORDER BY revenue DESC")
    return [{"channel": r["channel"], "revenue": float(r["revenue"]),
             "orders": r["orders"]} for r in cur.fetchall()]


def revenue_trend_data(cur, days: int, channel: str | None, owner: int | None = None) -> list:
    """Revenue harian; tanggal kosong diisi 0."""
    ch = f"AND o.channel = '{channel}'" if channel else ""
    own = f" AND o.owner_id = {int(owner)}" if owner else ""
    d = int(days)
    cur.execute(
        f"SELECT DATE(o.created_at) AS d, COALESCE(SUM(o.total),0) AS revenue "
        f"FROM orders o WHERE o.status='completed' "
        f"AND o.created_at >= NOW() - INTERVAL {d} DAY {ch}{own} "
        f"GROUP BY DATE(o.created_at)")
    by_date = {str(r["d"]): float(r["revenue"]) for r in cur.fetchall()}
    out = []
    start = (datetime.now() - timedelta(days=d - 1)).date()
    for i in range(d):
        day = (start + timedelta(days=i)).isoformat()
        out.append({"date": day, "revenue": by_date.get(day, 0.0)})
    return out
