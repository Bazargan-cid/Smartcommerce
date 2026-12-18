"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart as RePie, Pie, Cell,
} from "recharts";
import {
  Wallet, ShoppingCart, TrendingUp, TrendingDown, Sparkles,
  Database, ArrowRight, CircleDollarSign,
} from "lucide-react";
import { toast } from "sonner";
import { api, rupiah } from "@/lib/api";

const CH_COLOR: Record<string, string> = {
  shopee: "var(--ch-shopee)", tokopedia: "var(--ch-tokopedia)",
  lazada: "var(--ch-lazada)", manual: "var(--ch-manual)",
};

const LOOP = [
  { label: "Store data", desc: "Customers, products, and orders from every channel — CRM, catalog, and orders are the data source." },
  { label: "Compute metrics", desc: "The backend computes revenue, best sellers, repeat purchase, and cancellations with SQL — exact numbers, not guesses." },
  { label: "Detect gaps", desc: "Rules + thresholds scan for 7 gap types: dead stock, near-out best sellers, inactive customers, and more." },
  { label: "AI recommends", desc: "AI reads the real gap data (RAG), explains the risk, and suggests one concrete action." },
  { label: "Owner decides", desc: "You decide the action: win-back campaign, bundle promo, restock, or loyalty program." },
  { label: "AI writes content", desc: "AI writes ready-to-send campaign copy for WhatsApp, email, or Instagram — only real prices & stock." },
  { label: "New orders", desc: "Campaign runs, new orders come in, data refreshes — the growth loop turns again." },
];

function useCountUp(target: number | null, duration = 1000) {
  const [val, setVal] = useState<number | null>(null);
  const prev = useRef<number>(0);
  useEffect(() => {
    if (target === null) return;
    const from = prev.current;
    const diff = target - from;
    if (diff === 0) { setVal(target); return; }
    let elapsed = 0;
    const step = 16;
    const timer = setInterval(() => {
      elapsed += step;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(Math.round(from + diff * eased));
      if (progress >= 1) { prev.current = target; clearInterval(timer); }
    }, step);
    return () => clearInterval(timer);
  }, [target, duration]);
  return val;
}

function StatCard({ label, value, rawValue, delta, icon, iconBg, iconColor }: any) {
  const animated = useCountUp(rawValue ?? null);
  const display = rawValue !== undefined && animated !== null
    ? (typeof rawValue === "number" && rawValue > 1000
      ? "Rp " + animated.toLocaleString("id-ID")
      : animated)
    : value;

  return (
    <div className="card lift stat">
      <div className="icon" style={{ background: iconBg, color: iconColor }}>{icon}</div>
      <div>
        <div className="label">{label}</div>
        <div className="value num">{display ?? "—"}</div>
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
  const [nameToko, setNameToko] = useState("");
  const [greet, setGreet] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const h = new Date().getHours();
    setGreet(h < 11 ? "Good morning" : h < 15 ? "Good afternoon" : h < 19 ? "Good evening" : "Good night");
    api("/auth/me").then((u: any) => {
      setOwnerName(u?.name || "Owner");
      setNameToko(u?.store_name || "");
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const q = `days=${days}${channel ? `&channel=${channel}` : ""}`;
    setErr("");
    api(`/analytics/summary?${q}`).then(setSummary).catch((e) => setErr(e.message));
    api(`/analytics/revenue-trend?${q}`).then(setTrend).catch((e: any) => toast.error(e?.message));
    api(`/analytics/top-products?limit=5&days=${days === "all" ? 30 : days}`).then(setTop).catch((e: any) => toast.error(e?.message));
    if (!channel) {
      api(`/analytics/by-channel?days=${days === "all" ? 30 : days}`).then(setByCh).catch((e: any) => toast.error(e?.message));
    } else {
      setByCh([]);
    }
    api("/insights").then((d: any) => setGapCount(d?.gaps?.length || 0)).catch(() => {});
  }, [days, channel]);

  const pct = (cur: number, prev: number) =>
    prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;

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
        <div style={{
          width: 42, height: 42, borderRadius: 999,
          background: "linear-gradient(135deg,#b23a24,#9c3120)",
          color: "#fff", display: "grid", placeItems: "center",
          fontWeight: 800, fontSize: 16, flexShrink: 0,
          boxShadow: "0 4px 12px -4px rgba(178,58,36,.4)",
        }}>
          {ownerName[0]?.toUpperCase() || "O"}
        </div>
      </div>

      {/* Filters */}
      <div className="pillrow mb">
        {["7", "30", "90", "all"].map((d) => (
          <button key={d} className={`pill num ${days === d ? "on" : ""}`} onClick={() => setDays(d)}>
            {d === "all" ? "All" : `${d} days`}
          </button>
        ))}
        <span style={{ width: 8 }} />
        <button className={`pill ${!channel ? "on" : ""}`} onClick={() => setChannel("")}>All channels</button>
        {["shopee", "tokopedia", "lazada", "manual"].map((c) => (
          <button key={c} className={`pill ${channel === c ? "on" : ""}`} onClick={() => setChannel(c)}>
            {c[0].toUpperCase() + c.slice(1)}
          </button>
        ))}
      </div>

      {err && <div className="card" style={{ color: "var(--danger)", marginBottom: 16 }}>{err}</div>}

      {/* Onboarding */}
      {summary && summary.orders_count === 0 && summary.products_count === 0 && (
        <div className="card scale-in" style={{ textAlign: "center", padding: 40, marginBottom: 16 }}>
          <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 8 }}>
            Welcome to {nameToko || "your new store"}! 🎉
          </div>
          <div className="muted" style={{ fontSize: 13.5, marginBottom: 22, lineHeight: 1.6 }}>
            This store is still empty — start with one of the steps below, or load
            sample data to see every feature working.
          </div>
          <div className="grid cols-3" style={{ textAlign: "left", marginBottom: 22 }}>
            {[
              { href: "/products", title: "1. Add your first product", desc: "Katalog + stok — harga di sini jadi sumber kebenaran orders." },
              { href: "/customers", title: "2. Add customers", desc: "Customer data feeds segmentation & AI campaign targeting." },
              { href: "/orders", title: "3. Record your first order", desc: "Orders flow in → metrics & AI analysis come alive." },
            ].map((item) => (
              <Link key={item.href} href={item.href} className="card lift" style={{ textDecoration: "none", color: "inherit", padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 5 }}>{item.title}</div>
                <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>{item.desc}</div>
              </Link>
            ))}
          </div>
          <button className="btn grad" onClick={async () => {
            setSeeding(true);
            try {
              await api("/seed-demo", { method: "POST" });
              toast.success("Sample data loaded!");
              window.location.reload();
            } catch (e: any) { toast.error(e?.message || "Failed"); }
            setSeeding(false);
          }} disabled={seeding}>
            <Database size={15} /> {seeding ? "Loading…" : "Load sample data"}
          </button>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid cols-4 stagger">
        <StatCard label="Revenue" icon={<Wallet size={20} />} iconBg="rgba(99,102,241,.1)" iconColor="#6366f1"
          value={summary ? rupiah(summary.revenue) : "—"}
          rawValue={summary?.revenue}
          delta={summary ? pct(summary.revenue, summary.revenue_previous) : null} />
        <StatCard label="Completed orders" icon={<ShoppingCart size={20} />} iconBg="rgba(5,150,105,.1)" iconColor="#059669"
          value={summary?.orders_count ?? "—"}
          rawValue={summary?.orders_count}
          delta={null} />
        <StatCard label="Avg order value" icon={<CircleDollarSign size={20} />} iconBg="rgba(217,119,6,.1)" iconColor="#d97706"
          value={summary ? rupiah(summary.avg_orders_value) : "—"}
          rawValue={summary?.avg_orders_value}
          delta={null} />
        <StatCard label="Cancelled" icon={<TrendingDown size={20} />} iconBg="rgba(220,38,38,.1)" iconColor="#dc2626"
          value={summary?.cancelled_count ?? "—"}
          rawValue={summary?.cancelled_count}
          delta={null} />
      </div>

      {/* Charts */}
      <div className="grid cols-8-4 mt">
        <div className="card lift">
          <h2 style={{ marginBottom: 14, fontWeight: 800, fontSize: 16 }}>Daily revenue trend</h2>
          {trend.length ? (
            <ResponsiveContainer width="100%" height={230}>
              <AreaChart data={trend}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" tick={{ fontSize: 10.5, fill: "var(--faint)" }}
                  tickFormatter={(d: string) => d.slice(5)} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10.5, fill: "var(--faint)" }} axisLine={false} tickLine={false}
                  tickFormatter={(v: number): string =>
                    v >= 1000000 ? `${(v / 1e6).toFixed(1)}jt` : v >= 1000 ? `${Math.round(v / 1000)}rb` : String(v)} />
                <Tooltip
                  formatter={(v: any) => [rupiah(v), "Revenue"]}
                  labelStyle={{ fontWeight: 700, color: "var(--text)" }}
                  contentStyle={{ borderRadius: 12, border: "1px solid var(--border)", fontSize: 12.5, background: "var(--card)", color: "var(--text)" }} />
                <Area type="monotone" dataKey="revenue" stroke="#6366f1" strokeWidth={2.5} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <div className="skeleton" style={{ height: 230 }} />}
        </div>

        <div className="card lift">
          <h2 style={{ marginBottom: 10, fontWeight: 800, fontSize: 16 }}>By channel</h2>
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
                  <span className="muted num" style={{ fontSize: 12 }}>{c.orders} orders</span>
                </div>
              ))}
            </>
          ) : <div className="skeleton" style={{ height: 200 }} />}
        </div>
      </div>

      {/* Best sellers + AI spotlight */}
      <div className="grid cols-2 mt">
        <div className="card lift">
          <h2 style={{ marginBottom: 16, fontWeight: 800, fontSize: 16 }}>Best sellers</h2>
          {top.map((t, i) => {
            const max = top[0]?.sold || 1;
            return (
              <div key={t.product_id} style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 14 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: 9, display: "grid", placeItems: "center",
                  background: i === 0 ? "linear-gradient(135deg,#9c4a08,#a85409)" : "rgba(99,102,241,.08)",
                  color: i === 0 ? "#fff" : "var(--muted)", fontWeight: 800, fontSize: 12.5, flexShrink: 0,
                }}>{i + 1}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 5 }}>{t.product_name}</div>
                  <div className="progress-bar">
                    <div className="fill" style={{ width: `${(t.sold / max) * 100}%` }} />
                  </div>
                </div>
                <div className="right">
                  <div className="num" style={{ fontWeight: 800, fontSize: 13 }}>{t.sold} sold</div>
                  <div className="muted num" style={{ fontSize: 12 }}>{rupiah(t.revenue)}</div>
                </div>
              </div>
            );
          })}
          {!top.length && <><div className="skeleton sk-row" /><div className="skeleton sk-row" /><div className="skeleton sk-row" /></>}
        </div>

        {/* AI spotlight */}
        <div className="card lift" style={{
          background: "linear-gradient(135deg,#1e1b4b,#4338ca)",
          border: "none", color: "#fff", display: "flex", flexDirection: "column", gap: 14,
        }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <div style={{
              width: 44, height: 44, borderRadius: 13,
              background: "rgba(255,255,255,.16)",
              display: "grid", placeItems: "center",
            }}>
              <Sparkles size={20} className={gapCount > 0 ? "pulse" : ""} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>AI found {gapCount} gaps</div>
              <div style={{ fontSize: 12.5, opacity: 0.7 }}>SQL numbers · AI explains · RAG</div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {LOOP.map((s, i) => (
              <button key={s.label}
                aria-pressed={activeStep === i}
                onClick={() => setActiveStep(activeStep === i ? null : i)}
                style={{
                  fontSize: 11.5, padding: "5px 11px", borderRadius: 999, fontWeight: 700,
                  border: "none", cursor: "pointer", fontFamily: "inherit", color: "#fff",
                  background: activeStep === i ? "#fff"
                    : i >= 2 && i <= 5 ? "rgba(192,61,38,.8)"
                    : "rgba(255,255,255,.15)",
                  ...(activeStep === i ? { color: "var(--grad-1)" } : {}),
                  transition: "all 0.2s",
                }}>
                {i + 1}. {s.label}
              </button>
            ))}
          </div>

          {activeStep !== null && (
            <div key={activeStep} className="fade-in" role="status" style={{
              background: "rgba(255,255,255,.1)", borderRadius: 12,
              padding: "11px 14px", fontSize: 13, lineHeight: 1.55,
              border: "1px solid rgba(255,255,255,.18)",
            }}>
              <b>Step {activeStep + 1} — {LOOP[activeStep].label}:</b>{" "}
              {LOOP[activeStep].desc}
            </div>
          )}

          <Link href="/insights" className="btn grad" style={{ textDecoration: "none", alignSelf: "flex-start", marginTop: "auto" }}>
            View AI analysis <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </>
  );
}
