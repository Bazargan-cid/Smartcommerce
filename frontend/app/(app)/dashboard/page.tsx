"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart as RePie, Pie, Cell,
} from "recharts";
import {
  Wallet, ShoppingCart, TrendingUp, TrendingDown, UserRound, Sparkles, Database,
  ArrowRight, CircleDollarSign,
} from "lucide-react";
import { toast } from "sonner";
import { api, rupiah } from "@/lib/api";

const CH_COLOR: Record<string, string> = {
  shopee: "var(--ch-shopee)", tokopedia: "var(--ch-tokopedia)",
  lazada: "var(--ch-lazada)", manual: "var(--ch-manual)",
};

const LOOP = [
  { label: "Store data", desc: "Pelanggan, produk, dan orders masuk dari semua channel — CRM, katalog, dan orders adalah sumber data." },
  { label: "Compute metrics", desc: "The backend computes revenue, best sellers, repeat purchase, and cancellations with SQL — exact numbers, not guesses." },
  { label: "Detect gaps", desc: "Rules + thresholds scan for 7 gap types: dead stock, near-out best sellers, inactive customers, and more." },
  { label: "AI recommends", desc: "AI reads the real gap data (RAG), explains the risk, and suggests one concrete action." },
  { label: "Owner decides", desc: "You decide the action: win-back campaign, bundle promo, restock, or loyalty program." },
  { label: "AI writes content", desc: "AI writes ready-to-send campaign copy for WhatsApp, email, or Instagram — only real prices & stock." },
  { label: "New orders", desc: "Kampanye berjalan, orders baru masuk, data kembali diperbarui — lingkaran pertumbuhan berputar lagi." },
];

export default function DashboardPage() {
  const [days, setDays] = useState("30");
  const [channel, setChannel] = useState("");
  const [summary, setSummary] = useState<any>(null);
  const [trend, setTrend] = useState<any[]>([]);
  const [byCh, setByCh] = useState<any[]>([]);
  const [top, setTop] = useState<any[]>([]);
  const [gapCount, setGapCount] = useState(0);
  const [activeStep, setActiveStep] = useState<number | null>(2);
  const [seeding, setSeeding] = useState(false);
  const [ownerName, setOwnerName] = useState("Owner");
  const [err, setErr] = useState("");

  const [nameToko, setNameToko] = useState("");
  useEffect(() => {
    api("/auth/me").then((u: any) => {
      setOwnerName(u?.name || "Owner");
      setNameToko(u?.store_name || "");
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const q = `days=${days}${channel ? `&channel=${channel}` : ""}`;
    api(`/analytics/summary?${q}`).then(setSummary).catch((e) => setErr(e.message));
    api(`/analytics/revenue-trend?${q}`).then(setTrend).catch((e: any) => toast.error("Backend unreachable: " + (e?.message || "try again")));
    api(`/analytics/top-products?limit=5&days=${days === "all" ? 30 : days}`)
      .then(setTop).catch((e: any) => toast.error("Backend unreachable: " + (e?.message || "try again")));
    if (!channel) {
      api(`/analytics/by-channel?days=${days === "all" ? 30 : days}`).then(setByCh).catch((e: any) => toast.error("Backend unreachable: " + (e?.message || "try again")));
    } else {
      setByCh([]);
    }
    api("/insights").then((d: any) => setGapCount(d?.gaps?.length || 0)).catch((e: any) => toast.error("Backend unreachable: " + (e?.message || "try again")));
  }, [days, channel]);

  const pct = (cur: number, prev: number) =>
    prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;

  const [greet, setGreet] = useState("");
  useEffect(() => {
    const hour = new Date().getHours();
    setGreet(hour < 11 ? "Good morning" : hour < 15 ? "Selamat siang"
      : hour < 19 ? "Selamat sore" : "Selamat malam");
  }, []);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{greet ? `${greet}, ${ownerName}` : "Dashboard"}</h1>
          <div className="sub">
            {summary
              ? `${nameToko || "Your store"} recorded ${rupiah(summary.revenue)} from ${summary.orders_count} completed orders${channel ? ` on ${channel}` : ""}.`
              : "Loading store summary…"}
          </div>
        </div>
        <div className="avatar">O</div>
      </div>

      <div className="pillrow mb">
        {["7", "30", "90", "all"].map((d) => (
          <button key={d} className={`pill num ${days === d ? "on" : ""}`} onClick={() => setDays(d)}>
            {d === "all" ? "All" : `${d} days`}
          </button>
        ))}
        <span style={{ width: 10 }} />
        <button className={`pill ${!channel ? "on" : ""}`} onClick={() => setChannel("")}>All channels</button>
        {["shopee", "tokopedia", "lazada", "manual"].map((c) => (
          <button key={c} className={`pill ${channel === c ? "on" : ""}`} onClick={() => setChannel(c)}>
            {c[0].toUpperCase() + c.slice(1)}
          </button>
        ))}
      </div>

      {err && <div className="card" style={{ color: "var(--danger)" }}>{err}</div>}

      {summary && summary.orders_count === 0 && summary.products_count === 0 && (
        <div className="card" style={{ textAlign: "center", padding: 36, marginBottom: 16 }}>
          <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 6 }}>
            Welcome to {nameToko || "your new store"}! 🎉
          </div>
          <div className="muted" style={{ fontSize: 13.5, marginBottom: 18, lineHeight: 1.55 }}>
            Toko ini masih kosong — mulai dari salah satu langkah di bawah, atau muat
            data contoh untuk melihat semua fitur bekerja.
          </div>
          <div className="grid cols-3" style={{ textAlign: "left", marginBottom: 18 }}>
            <Link href="/products" className="card lift" style={{ textDecoration: "none", color: "inherit", padding: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>1. Add your first product</div>
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                Katalog + stok — harga di sini jadi sumber kebenaran orders.
              </div>
            </Link>
            <Link href="/customers" className="card lift" style={{ textDecoration: "none", color: "inherit", padding: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>2. Add customers</div>
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                Customer data feeds segmentation &amp; AI campaign targeting.
              </div>
            </Link>
            <Link href="/orders" className="card lift" style={{ textDecoration: "none", color: "inherit", padding: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>3. Catat orders pertama</div>
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                Orders flow in → metrics &amp; AI analysis come alive.
              </div>
            </Link>
          </div>
          <button
            className="btn grad"
            onClick={async () => {
              setSeeding(true);
              try {
                await api("/seed-demo", { method: "POST" });
                toast.success("Sample data loaded — dashboard refreshed");
                window.location.reload();
              } catch (e: any) {
                toast.error(e?.message || "Failed to load sample data");
              }
              setSeeding(false);
            }}
            disabled={seeding}
          >
            <Database size={15} /> {seeding ? "Memuat…" : "Load sample data"}
          </button>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid cols-4 stagger">
        <StatCard label="Revenue" icon={<Wallet size={20} />} iconBg="#eef2ff" iconColor="#6366f1"
          value={summary ? rupiah(summary.revenue) : "—"}
          delta={summary ? pct(summary.revenue, summary.revenue_previous) : null} />
        <StatCard label="Completed orders" icon={<ShoppingCart size={20} />} iconBg="#ecfdf5" iconColor="#059669"
          value={summary?.orders_count ?? "—"} delta={null} />
        <StatCard label="Average order value" icon={<CircleDollarSign size={20} />} iconBg="#fff7ed" iconColor="#d97706"
          value={summary ? rupiah(summary.avg_orders_value) : "—"} delta={null} />
        <StatCard label="Cancelled orders" icon={<TrendingDown size={20} />} iconBg="#fef2f2" iconColor="#dc2626"
          value={summary?.cancelled_count ?? "—"} delta={null} />
      </div>

      {/* Grafik */}
      <div className="grid cols-8-4 mt">
        <div className="card lift">
          <h2 style={{ marginBottom: 14, fontWeight: 800, fontSize: 16 }}>Daily revenue trend</h2>
          {trend.length ? (
            <ResponsiveContainer width="100%" height={230}>
              <AreaChart data={trend}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" tick={{ fontSize: 10.5, fill: "#94a3b8" }}
                  tickFormatter={(d: string) => d.slice(5)} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10.5, fill: "#94a3b8" }} axisLine={false} tickLine={false}
                  tickFormatter={(v: number): string => v >= 1000000 ? `${(v / 1e6).toFixed(1)}jt` : v >= 1000 ? `${Math.round(v / 1000)}rb` : String(v)} />
                <Tooltip formatter={(v: any) => [rupiah(v), "Revenue"]} labelStyle={{ fontWeight: 700 }}
                  contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 12.5 }} />
                <Area type="monotone" dataKey="revenue" stroke="#6366f1" strokeWidth={2.5}
                  fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <div className="skeleton" style={{ height: 230 }} />}
        </div>

        <div className="card lift">
          <h2 style={{ marginBottom: 6, fontWeight: 800, fontSize: 16 }}>Revenue by channel</h2>
          {byCh.length ? (
            <>
              <ResponsiveContainer width="100%" height={150}>
                <RePie>
                  <Pie data={byCh} dataKey="revenue" nameKey="channel"
                    innerRadius={40} outerRadius={62} paddingAngle={3} strokeWidth={0}>
                    {byCh.map((c) => <Cell key={c.channel} fill={CH_COLOR[c.channel]} />)}
                  </Pie>
                </RePie>
              </ResponsiveContainer>
              {byCh.map((c) => (
                <div key={c.channel} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7, fontSize: 13 }}>
                  <span className={`ch-channel ch-${c.channel}`}>{c.channel}</span>
                  <span className="num" style={{ fontWeight: 700 }}>{rupiah(c.revenue)}</span>
                  <span className="muted num" style={{ fontSize: 12.5 }}>{c.orders} orders</span>
                </div>
              ))}
            </>
          ) : <div className="skeleton" style={{ height: 200 }} />}
        </div>
      </div>

      {/* Top produk + spotlight AI */}
      <div className="grid cols-2 mt">
        <div className="card lift">
          <h2 style={{ marginBottom: 14, fontWeight: 800, fontSize: 16 }}>Best sellers</h2>
          {top.map((t, i) => {
            const max = top[0]?.sold || 1;
            return (
              <div key={t.product_id} style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
                <div style={{
                  width: 26, height: 26, borderRadius: 8, display: "grid", placeItems: "center",
                  background: i === 0 ? "linear-gradient(135deg,#9c4a08,#a85409)" : "#f1f5f9",
                  color: i === 0 ? "#fff" : "#4b5563", fontWeight: 800, fontSize: 12.5,
                }}>{i + 1}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{t.product_name}</div>
                  <div style={{ height: 6, borderRadius: 99, background: "#f1f5f9", marginTop: 5 }}>
                    <div style={{
                      height: "100%", borderRadius: 99,
                      width: `${(t.sold / max) * 100}%`,
                      background: "linear-gradient(90deg,#6366f1,#8b5cf6)",
                    }} />
                  </div>
                </div>
                <div className="right">
                  <div className="num" style={{ fontWeight: 800 }}>{t.sold} sold</div>
                  <div className="muted num" style={{ fontSize: 12.5 }}>{rupiah(t.revenue)}</div>
                </div>
              </div>
            );
          })}
          {!top.length && <div className="skeleton sk-row" />}
        </div>

        <div className="card lift" style={{
          background: "linear-gradient(135deg,#1e1b4b,#4338ca)",
          border: "none", color: "#fff", display: "flex", flexDirection: "column", gap: 12,
        }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <div style={{ width: 42, height: 42, borderRadius: 13, background: "rgba(255,255,255,.16)", display: "grid", placeItems: "center" }}>
              <Sparkles size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>AI found {gapCount} gaps in your store</div>
              <div style={{ fontSize: 12.5, opacity: 0.75 }}>Numbers are computed with SQL from real data — AI explains & recommends.</div>
            </div>
          </div>
          <div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "4px 0 10px" }}>
              {LOOP.map((s, i) => (
                <button
                  key={s.label}
                  aria-label={`Langkah ${i + 1}: ${s.label}`}
                  aria-pressed={activeStep === i}
                  onClick={() => setActiveStep(activeStep === i ? null : i)}
                  style={{
                    fontSize: 12, padding: "6px 11px", borderRadius: 99, fontWeight: 700,
                    border: "none", cursor: "pointer", fontFamily: "inherit",
                    color: "#fff",
                    background: activeStep === i
                      ? "#fff"
                      : i >= 2 && i <= 5 ? "var(--accent)" : "rgba(255,255,255,.16)",
                    ...(activeStep === i ? { color: "var(--grad-1)" } : {}),
                  }}
                >
                  {i + 1}. {s.label}
                </button>
              ))}
            </div>
            {activeStep !== null && (
              <div
                key={activeStep}
                className="fade-in"
                role="status"
                style={{
                  background: "rgba(255,255,255,.12)", borderRadius: 12,
                  padding: "11px 14px", fontSize: 13, lineHeight: 1.55,
                  border: "1px solid rgba(255,255,255,.18)",
                }}
              >
                <b>Step {activeStep + 1} — {LOOP[activeStep].label}:</b>{" "}
                {LOOP[activeStep].desc}
              </div>
            )}
            {activeStep === null && (
              <div style={{ fontSize: 12, opacity: 0.6 }}>
                Click any step to see what it does.
              </div>
            )}
          </div>
          <Link href="/insights" className="btn grad" style={{ textDecoration: "none", alignSelf: "flex-start" }}>
            View AI analysis <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </>
  );
}

function StatCard({ label, value, delta, icon, iconBg, iconColor }: any) {
  return (
    <div className="card lift stat">
      <div className="icon" style={{ background: iconBg, color: iconColor }}>{icon}</div>
      <div>
        <div className="label">{label}</div>
        <div className="value num">{value}</div>
        {delta !== null && delta !== undefined && (
          <div className={`delta ${delta >= 0 ? "up" : "down"}`}>
            {delta >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
            {delta >= 0 ? "+" : ""}{delta}% vs previous period
          </div>
        )}
      </div>
    </div>
  );
}
