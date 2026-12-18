"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart as RePie, Pie, Cell,
} from "recharts";
import {
  Wallet, ShoppingCart, TrendingUp, TrendingDown, Sparkles,
  Database, ArrowRight, CircleDollarSign, Zap,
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

function useCountUp(target: number | null, duration = 1200) {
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
      const eased = 1 - Math.pow(1 - progress, 4);
      setVal(Math.round(from + diff * eased));
      if (progress >= 1) { prev.current = target; clearInterval(timer); }
    }, step);
    return () => clearInterval(timer);
  }, [target, duration]);
  return val;
}

function StatCard({ label, value, rawValue, delta, icon, iconBg, iconColor, index = 0 }: any) {
  const animated = useCountUp(rawValue ?? null);
  const display = rawValue !== undefined && animated !== null
    ? (typeof rawValue === "number" && rawValue > 1000
      ? "Rp " + animated.toLocaleString("id-ID")
      : animated)
    : value;

  return (
    <div className="card lift shimmer-hover" style={{ animationDelay: `${index * 0.08}s` }}>
      <div className="stat">
        <div className="icon" style={{
          background: iconBg, color: iconColor,
          boxShadow: `0 8px 20px -8px ${iconColor}60`,
        }}>{icon}</div>
        <div style={{ flex: 1 }}>
          <div className="label">{label}</div>
          <div className="value num" style={{ animation: rawValue !== null ? "countUp 0.5s ease both" : "none" }}>
            {display ?? "—"}
          </div>
          {delta !== null && delta !== undefined && (
            <div className={`delta ${delta >= 0 ? "up" : "down"}`}>
              {delta >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
              {delta >= 0 ? "+" : ""}{delta}% vs prev
            </div>
          )}
        </div>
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
      {/* Header */}
      <div className="topbar">
        <div>
          <h1 style={{ background: "linear-gradient(135deg,var(--text),var(--muted))", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
            {greet ? `${greet}, ${ownerName} 👋` : "Dashboard"}
          </h1>
          <div className="sub">
            {summary
              ? `${nameToko || "Your store"} · ${rupiah(summary.revenue)} from ${summary.orders_count} completed orders${channel ? ` on ${channel}` : ""}`
              : "Loading store summary…"}
          </div>
        </div>
        <div style={{
          width: 44, height: 44, borderRadius: 13,
          background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
          color: "#fff", display: "grid", placeItems: "center",
          fontWeight: 800, fontSize: 17, flexShrink: 0,
          boxShadow: "0 6px 16px -6px rgba(99,102,241,.6)",
          animation: "float 3s ease-in-out infinite",
        }}>
          {ownerName[0]?.toUpperCase() || "O"}
        </div>
      </div>

      {/* Filters */}
      <div className="pillrow mb">
        {["7", "30", "90", "all"].map((d) => (
          <button key={d} className={`pill num ${days === d ? "on" : ""}`} onClick={() => setDays(d)}>
            {d === "all" ? "All time" : `${d}d`}
          </button>
        ))}
        <span style={{ width: 1, height: 20, background: "var(--border)", margin: "0 4px" }} />
        <button className={`pill ${!channel ? "on" : ""}`} onClick={() => setChannel("")}>All channels</button>
        {["shopee", "tokopedia", "lazada", "manual"].map((c) => (
          <button key={c} className={`pill ${channel === c ? "on" : ""}`} onClick={() => setChannel(c)}>
            {c[0].toUpperCase() + c.slice(1)}
          </button>
        ))}
      </div>

      {err && <div className="card" style={{ color: "var(--danger)", marginBottom: 16, borderColor: "#fecaca" }}>{err}</div>}

      {/* Onboarding */}
      {summary && summary.orders_count === 0 && summary.products_count === 0 && (
        <div className="card scale-in card-accent-top" style={{ textAlign: "center", padding: 48, marginBottom: 20 }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>🎉</div>
          <div style={{ fontWeight: 800, fontSize: 20, marginBottom: 8 }}>
            Welcome to {nameToko || "your new store"}!
          </div>
          <div className="muted" style={{ fontSize: 13.5, marginBottom: 28, lineHeight: 1.7, maxWidth: 480, margin: "0 auto 28px" }}>
            Your store is empty — start with one of the steps below, or load sample data to see every feature working.
          </div>
          <div className="grid cols-3" style={{ textAlign: "left", marginBottom: 28, maxWidth: 700, margin: "0 auto 28px" }}>
            {[
              { href: "/products", title: "1. Add your first product", desc: "Catalog + stock — prices here are the source of truth for orders.", emoji: "📦" },
              { href: "/customers", title: "2. Add customers", desc: "Customer data feeds segmentation & AI campaign targeting.", emoji: "👥" },
              { href: "/orders", title: "3. Record your first order", desc: "Orders flow in → metrics & AI analysis come alive.", emoji: "🛒" },
            ].map((item) => (
              <Link key={item.href} href={item.href} className="card lift" style={{ textDecoration: "none", color: "inherit", padding: 20 }}>
                <div style={{ fontSize: 28, marginBottom: 10 }}>{item.emoji}</div>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>{item.title}</div>
                <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.6 }}>{item.desc}</div>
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
        <StatCard index={0} label="Revenue" icon={<Wallet size={20} />} iconBg="rgba(99,102,241,.12)" iconColor="#6366f1"
          value={summary ? rupiah(summary.revenue) : "—"}
          rawValue={summary?.revenue}
          delta={summary ? pct(summary.revenue, summary.revenue_previous) : null} />
        <StatCard index={1} label="Completed orders" icon={<ShoppingCart size={20} />} iconBg="rgba(5,150,105,.12)" iconColor="#059669"
          value={summary?.orders_count ?? "—"}
          rawValue={summary?.orders_count}
          delta={null} />
        <StatCard index={2} label="Avg order value" icon={<CircleDollarSign size={20} />} iconBg="rgba(217,119,6,.12)" iconColor="#d97706"
          value={summary ? rupiah(summary.avg_orders_value) : "—"}
          rawValue={summary?.avg_orders_value}
          delta={null} />
        <StatCard index={3} label="Cancelled" icon={<TrendingDown size={20} />} iconBg="rgba(220,38,38,.12)" iconColor="#dc2626"
          value={summary?.cancelled_count ?? "—"}
          rawValue={summary?.cancelled_count}
          delta={null} />
      </div>

      {/* Charts */}
      <div className="grid cols-8-4 mt">
        <div className="card lift">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <h2 style={{ fontWeight: 800, fontSize: 16 }}>Revenue trend</h2>
            <span className="chip" style={{ fontSize: 11.5 }}>{days === "all" ? "All time" : `Last ${days} days`}</span>
          </div>
          {trend.length ? (
            <ResponsiveContainer width="100%" height={230}>
              <AreaChart data={trend}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.01} />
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
                  contentStyle={{ borderRadius: 12, border: "1px solid var(--border)", fontSize: 12.5, background: "var(--card)", color: "var(--text)", boxShadow: "0 8px 24px rgba(0,0,0,.12)" }} />
                <Area type="monotone" dataKey="revenue" stroke="#6366f1" strokeWidth={2.5} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <div className="skeleton" style={{ height: 230 }} />}
        </div>

        <div className="card lift">
          <h2 style={{ marginBottom: 14, fontWeight: 800, fontSize: 16 }}>By channel</h2>
          {byCh.length ? (
            <>
              <ResponsiveContainer width="100%" height={140}>
                <RePie>
                  <Pie data={byCh} dataKey="revenue" nameKey="channel"
                    innerRadius={38} outerRadius={58} paddingAngle={4} strokeWidth={0}>
                    {byCh.map((c) => <Cell key={c.channel} fill={CH_COLOR[c.channel]} />)}
                  </Pie>
                </RePie>
              </ResponsiveContainer>
              <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                {byCh.map((c) => (
                  <div key={c.channel} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                    <span className={`ch-channel ch-${c.channel}`}>{c.channel}</span>
                    <span className="num" style={{ fontWeight: 700, flex: 1 }}>{rupiah(c.revenue)}</span>
                    <span className="muted num" style={{ fontSize: 12 }}>{c.orders} orders</span>
                  </div>
                ))}
              </div>
            </>
          ) : <div className="skeleton" style={{ height: 200 }} />}
        </div>
      </div>

      {/* Best sellers + AI spotlight */}
      <div className="grid cols-2 mt">
        <div className="card lift">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 18 }}>
            <h2 style={{ fontWeight: 800, fontSize: 16 }}>Best sellers</h2>
            <Zap size={15} style={{ color: "#d97706" }} />
          </div>
          {top.map((t, i) => {
            const max = top[0]?.sold || 1;
            return (
              <div key={t.product_id} style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
                <div style={{
                  width: 30, height: 30, borderRadius: 9, display: "grid", placeItems: "center",
                  background: i === 0
                    ? "linear-gradient(135deg,#f59e0b,#d97706)"
                    : i === 1 ? "linear-gradient(135deg,#94a3b8,#64748b)"
                    : i === 2 ? "linear-gradient(135deg,#cd7c2f,#a85409)"
                    : "rgba(99,102,241,.08)",
                  color: i < 3 ? "#fff" : "var(--muted)", fontWeight: 800, fontSize: 12.5, flexShrink: 0,
                  boxShadow: i === 0 ? "0 4px 10px -4px rgba(245,158,11,.5)" : "none",
                }}>{i + 1}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>{t.product_name}</div>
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
          background: "linear-gradient(135deg,#1e1b4b 0%,#312e81 50%,#1e1b4b 100%)",
          backgroundSize: "200% 200%",
          animation: "gradientShift 8s ease infinite",
          border: "none", color: "#fff", display: "flex", flexDirection: "column", gap: 16,
        }}>
          {/* Decorative orbs */}
          <div style={{ position: "absolute", top: -20, right: -20, width: 120, height: 120, borderRadius: "50%", background: "rgba(139,92,246,.2)", filter: "blur(30px)", animation: "orb 6s ease-in-out infinite" }} />
          <div style={{ position: "absolute", bottom: -10, left: 20, width: 80, height: 80, borderRadius: "50%", background: "rgba(99,102,241,.15)", filter: "blur(20px)", animation: "orb 8s ease-in-out 2s infinite" }} />

          <div style={{ display: "flex", gap: 12, alignItems: "center", position: "relative" }}>
            <div style={{
              width: 46, height: 46, borderRadius: 14,
              background: "rgba(255,255,255,.15)",
              backdropFilter: "blur(10px)",
              display: "grid", placeItems: "center",
              border: "1px solid rgba(255,255,255,.2)",
              boxShadow: "0 4px 14px rgba(0,0,0,.2)",
            }}>
              <Sparkles size={22} className={gapCount > 0 ? "pulse" : ""} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 17 }}>AI found {gapCount} gaps</div>
              <div style={{ fontSize: 12, opacity: 0.65, marginTop: 2 }}>SQL numbers · AI explains · RAG</div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", position: "relative" }}>
            {LOOP.map((s, i) => (
              <button key={s.label}
                aria-pressed={activeStep === i}
                onClick={() => setActiveStep(activeStep === i ? null : i)}
                style={{
                  fontSize: 11.5, padding: "5px 12px", borderRadius: 999, fontWeight: 700,
                  border: "1px solid rgba(255,255,255,.15)", cursor: "pointer", fontFamily: "inherit",
                  color: activeStep === i ? "#1e1b4b" : "#fff",
                  background: activeStep === i
                    ? "#fff"
                    : i >= 2 && i <= 5 ? "rgba(192,61,38,.7)"
                    : "rgba(255,255,255,.12)",
                  transition: "all 0.2s",
                  transform: activeStep === i ? "scale(1.05)" : "scale(1)",
                }}>
                {i + 1}. {s.label}
              </button>
            ))}
          </div>

          {activeStep !== null && (
            <div key={activeStep} className="fade-in" role="status" style={{
              background: "rgba(255,255,255,.1)",
              backdropFilter: "blur(10px)",
              borderRadius: 12,
              padding: "13px 16px", fontSize: 13, lineHeight: 1.6,
              border: "1px solid rgba(255,255,255,.15)",
              position: "relative",
            }}>
              <b>Step {activeStep + 1} — {LOOP[activeStep].label}:</b>{" "}
              {LOOP[activeStep].desc}
            </div>
          )}

          <Link href="/insights" className="btn" style={{
            textDecoration: "none", alignSelf: "flex-start", marginTop: "auto",
            background: "rgba(255,255,255,.15)", border: "1px solid rgba(255,255,255,.25)",
            color: "#fff", backdropFilter: "blur(10px)", position: "relative",
          }}>
            View AI analysis <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </>
  );
}
