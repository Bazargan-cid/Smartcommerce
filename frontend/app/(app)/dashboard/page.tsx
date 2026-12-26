"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart as RePie, Pie, Cell,
} from "recharts";
import {
  Wallet, ShoppingCart, CircleDollarSign, TrendingDown, Sparkles,
  Database, ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { api, rupiah } from "@/lib/api";
import { Card, Badge, Stat } from "@/components/ui/card";
import { Pill, PillRow } from "@/components/ui/controls";

const CH_COLOR: Record<string, string> = {
  shopee: "#e2643c", tokopedia: "#2e9e5b", lazada: "#3b6fd4", manual: "#71766f",
};

/* count-up once on first render */
function useCountUp(target: number, duration = 700) {
  const [value, setValue] = useState(0);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min((t - t0) / duration, 1);
      setValue(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [target, duration]);
  return value;
}

function KpiValue({ value }: { value: number }) {
  const v = useCountUp(value);
  return <>{rupiah(Math.round(v))}</>;
}

function MiniSpark({ data, color }: { data: number[]; color: string }) {
  const max = Math.max(...data, 1);
  const w = 120, h = 34;
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * w},${h - (v / max) * (h - 6) - 3}`)
    .join(" ");
  return (
    <svg width="100%" height="34" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const LOOP_STEPS = [
  "Store data", "Metrics", "Detect gaps", "AI recommends",
  "Owner decides", "AI writes", "New orders",
];

export default function DashboardPage() {
  const [days, setDays] = useState("30");
  const [channel, setChannel] = useState("");
  const [summary, setSummary] = useState<any>(null);
  const [trend, setTrend] = useState<any[]>([]);
  const [prevTrend, setPrevTrend] = useState<any[]>([]);
  const [byCh, setByCh] = useState<any[]>([]);
  const [top, setTop] = useState<any[]>([]);
  const [gaps, setGaps] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [greet, setGreet] = useState("");
  const [ownerName, setOwnerName] = useState("Owner");
  const [storeName, setStoreName] = useState("");
  const [activeStep, setActiveStep] = useState<number | null>(2);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    const hour = new Date().getHours();
    setGreet(hour < 11 ? "Good morning" : hour < 15 ? "Good afternoon"
      : hour < 19 ? "Good evening" : "Good night");
    api("/auth/me").then((u: any) => {
      setOwnerName(u?.name || "Owner");
      setStoreName(u?.store_name || "");
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const q = `days=${days}${channel ? `&channel=${channel}` : ""}`;
    api(`/analytics/summary?${q}`).then(setSummary).catch((e) => setErr(e.message));
    const trendDays = days === "all" ? 90 : days;
    api(`/analytics/revenue-trend?days=${trendDays}${channel ? `&channel=${channel}` : ""}`)
      .then(setTrend).catch((e: any) => toast.error(e.message));
    api(`/analytics/revenue-trend?days=${Math.min(Number(trendDays) * 2, 180)}${channel ? `&channel=${channel}` : ""}`)
      .then((d: any) => {
        const half = Math.floor(d.length / 2);
        setPrevTrend(d.slice(0, half).map((r: any, i: number) => ({ ...r, prev: d[half + i]?.revenue || 0 })));
      }).catch(() => {});
    api(`/analytics/top-products?limit=5&days=${trendDays}`)
      .then(setTop).catch((e: any) => toast.error(e.message));
    if (!channel) {
      api(`/analytics/by-channel?days=${trendDays}`).then(setByCh).catch((e: any) => toast.error(e.message));
    } else {
      setByCh([]);
    }
    api("/insights").then((d: any) => setGaps(d?.gaps || [])).catch(() => {});
  }, [days, channel]);

  const pct = (cur: number, prev: number) =>
    prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;

  const sparkData = (trend || []).map((t) => t.revenue);
  const prevSpark = (prevTrend || []).map((t) => t.prev);

  return (
    <>
      {/* Greeting */}
      <div style={{ marginBottom: "var(--s5)" }}>
        <h1 style={{ fontSize: "var(--fs-2xl)", fontWeight: 800 }}>
          {greet ? `${greet}, ${ownerName}` : "Dashboard"}
        </h1>
        <div className="secondary" style={{ fontSize: "var(--fs-md)", marginTop: 2 }}>
          {summary
            ? `${storeName || "Your store"} recorded ${rupiah(summary.revenue)} from ${summary.orders_count} completed orders${channel ? ` on ${channel}` : ""}.`
            : "Loading store summary…"}
        </div>
      </div>

      <PillRow style={{ marginBottom: "var(--s4)" }}>
        {["7", "30", "90", "all"].map((d) => (
          <Pill key={d} on={days === d} onClick={() => setDays(d)}>
            {d === "all" ? "All time" : `${d}d`}
          </Pill>
        ))}
        <span style={{ width: 8 }} />
        <Pill on={!channel} onClick={() => setChannel("")}>All channels</Pill>
        {["shopee", "tokopedia", "lazada", "manual"].map((c) => (
          <Pill key={c} on={channel === c} onClick={() => setChannel(c)}>
            {c[0].toUpperCase() + c.slice(1)}
          </Pill>
        ))}
      </PillRow>

      {err && <Card style={{ color: "var(--danger)", marginBottom: "var(--s4)" }}>{err}</Card>}

      {/* Onboarding empty state */}
      {summary && summary.orders_count === 0 && summary.products_count === 0 && (
        <Card style={{ marginBottom: "var(--s4)" }}>
          <div style={{ textAlign: "center", padding: "var(--s6) 0" }}>
            <div style={{ fontWeight: 700, fontFamily: "var(--font-display)", fontSize: "var(--fs-lg)", marginBottom: 4 }}>
              Welcome to {storeName || "your new store"}!
            </div>
            <div className="muted" style={{ marginBottom: "var(--s4)", fontSize: "var(--fs-sm)" }}>
              This store is still empty — start with one of the steps below, or load sample data.
            </div>
            <div className="grid cols-3" style={{ textAlign: "left", marginBottom: "var(--s4)" }}>
              <Link href="/products" className="card-link"><Card hover style={{ padding: 14, textDecoration: "none", color: "inherit" }}>
                <div style={{ fontWeight: 700, fontSize: "var(--fs-sm)", marginBottom: 3 }}>1. Add your first product</div>
                <div className="muted" style={{ fontSize: "var(--fs-xs)", lineHeight: 1.5 }}>Catalog + stock — prices here become the source of truth for orders.</div>
              </Card></Link>
              <Link href="/customers" style={{ textDecoration: "none", color: "inherit" }}><Card hover style={{ padding: 14 }}>
                <div style={{ fontWeight: 700, fontSize: "var(--fs-sm)", marginBottom: 3 }}>2. Add customers</div>
                <div className="muted" style={{ fontSize: "var(--fs-xs)", lineHeight: 1.5 }}>Customer data feeds segmentation &amp; AI campaign targeting.</div>
              </Card></Link>
              <Link href="/orders" style={{ textDecoration: "none", color: "inherit" }}><Card hover style={{ padding: 14 }}>
                <div style={{ fontWeight: 700, fontSize: "var(--fs-sm)", marginBottom: 3 }}>3. Record your first order</div>
                <div className="muted" style={{ fontSize: "var(--fs-xs)", lineHeight: 1.5 }}>Orders flow in → metrics &amp; AI analysis come alive.</div>
              </Card></Link>
            </div>
            <button
              className="btn" style={{
                background: "var(--primary)", color: "var(--on-primary)",
                border: "none", borderRadius: "var(--r-ctl)", padding: "9px 18px",
                fontWeight: 650, cursor: "pointer", fontFamily: "inherit",
                fontSize: "var(--fs-md)",
              }}
              onClick={async () => {
                setSeeding(true);
                try {
                  await api("/seed-demo", { method: "POST" });
                  toast.success("Sample data loaded — dashboard refreshed");
                  window.location.reload();
                } catch (e: any) { toast.error(e?.message || "Failed to load sample data"); }
                setSeeding(false);
              }}
              disabled={seeding}
            >
              <Database size={14} aria-hidden="true" /> {seeding ? "Loading…" : "Load sample data"}
            </button>
          </div>
        </Card>
      )}

      {/* KPI row */}
      <div className="grid cols-4 stagger">
        <Stat label="Revenue" value={summary ? <KpiValue value={summary.revenue} /> : "—"}
          delta={summary ? pct(summary.revenue, summary.revenue_previous) : null}
          icon={<Wallet size={16} />} />
        <Stat label="Completed orders" value={String(summary?.orders_count ?? "—")}
          icon={<ShoppingCart size={16} />}
          sparkline={sparkData.length > 1 ? <MiniSpark data={sparkData} color="var(--primary)" /> : undefined} />
        <Stat label="Avg order value" value={summary ? rupiah(summary.avg_order_value) : "—"}
          icon={<CircleDollarSign size={16} />} />
        <Stat label="Cancelled" value={String(summary?.cancelled_count ?? "—")}
          icon={<TrendingDown size={16} />}
          sparkline={prevSpark.length > 1 ? <MiniSpark data={prevSpark.map((p: any) => p.prev)} color="var(--text-muted)" /> : undefined} />
      </div>

      {/* Charts */}
      <div className="grid cols-8-4" style={{ marginTop: "var(--s4)" }}>
        <Card>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "var(--s3)" }}>
            <h2>Revenue trend</h2>
            <span className="muted" style={{ fontSize: "var(--fs-xs)" }}>
              Last {days === "all" ? 90 : days} days
            </span>
          </div>
          {trend.length ? (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={trend}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" tick={{ fontSize: 10.5, fill: "var(--text-muted)" }}
                  tickFormatter={(d: string) => d.slice(5)} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10.5, fill: "var(--text-muted)" }} axisLine={false} tickLine={false}
                  tickFormatter={(v: number): string => v >= 1000000 ? `${(v / 1e6).toFixed(1)}jt` : v >= 1000 ? `${Math.round(v / 1000)}rb` : String(v)} />
                <Tooltip formatter={(v: any) => [rupiah(v), "Revenue"]} labelStyle={{ fontWeight: 700 }}
                  contentStyle={{
                    borderRadius: "var(--r-ctl)", border: "1px solid var(--line)",
                    background: "var(--surface)", fontSize: "var(--fs-sm)",
                    color: "var(--text)",
                  }} />
                <Area type="monotone" dataKey="revenue" stroke="var(--primary)" strokeWidth={2}
                  fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <div className="skeleton" style={{ height: 220 }} />}
        </Card>

        <Card>
          <h2 style={{ marginBottom: "var(--s2)" }}>By channel</h2>
          {byCh.length ? (
            <>
              <ResponsiveContainer width="100%" height={140}>
                <RePie>
                  <Pie data={byCh} dataKey="revenue" nameKey="channel"
                    innerRadius={38} outerRadius={58} paddingAngle={3} strokeWidth={0}>
                    {byCh.map((c) => <Cell key={c.channel} fill={CH_COLOR[c.channel] || "#71766f"} />)}
                  </Pie>
                </RePie>
              </ResponsiveContainer>
              {byCh.map((c) => (
                <div key={c.channel} style={{
                  display: "flex", alignItems: "center", gap: 8,
                  marginBottom: 6, fontSize: "var(--fs-sm)",
                }}>
                  <span style={{
                    width: 9, height: 9, borderRadius: 99, flexShrink: 0,
                    background: CH_COLOR[c.channel] || "#71766f",
                  }} aria-hidden="true" />
                  <span style={{ fontWeight: 600, minWidth: 70 }}>{c.channel}</span>
                  <span className="num secondary">{rupiah(c.revenue)}</span>
                  <span className="muted num" style={{ fontSize: "var(--fs-xs)", marginLeft: "auto" }}>
                    {c.orders} orders
                  </span>
                </div>
              ))}
            </>
          ) : <div className="skeleton" style={{ height: 200 }} />}
        </Card>
      </div>

      {/* Top products + opportunities */}
      <div className="grid cols-2" style={{ marginTop: "var(--s4)" }}>
        <Card>
          <h2 style={{ marginBottom: "var(--s3)" }}>Best sellers</h2>
          {top.map((t, i) => {
            const max = top[0]?.sold || 1;
            return (
              <div key={t.product_id} style={{
                display: "flex", gap: 10, alignItems: "center", marginBottom: 10,
              }}>
                <div style={{
                  width: 22, height: 22, borderRadius: "var(--r-ctl)",
                  display: "grid", placeItems: "center", flexShrink: 0,
                  background: i === 0 ? "var(--primary)" : "var(--bg-subtle)",
                  color: i === 0 ? "var(--on-primary)" : "var(--text-muted)",
                  fontWeight: 700, fontSize: 11,
                }}>{i + 1}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: "var(--fs-sm)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {t.product_name}
                  </div>
                  <div style={{
                    height: 4, borderRadius: 99, background: "var(--bg-subtle)", marginTop: 4,
                  }}>
                    <div style={{
                      height: "100%", borderRadius: 99,
                      width: `${(t.sold / max) * 100}%`,
                      background: "var(--primary)", opacity: 0.8,
                    }} />
                  </div>
                </div>
                <div className="right" style={{ flexShrink: 0 }}>
                  <div className="num" style={{ fontWeight: 700, fontSize: "var(--fs-sm)" }}>{t.sold} sold</div>
                  <div className="muted num" style={{ fontSize: "var(--fs-xs)" }}>{rupiah(t.revenue)}</div>
                </div>
              </div>
            );
          })}
          {!top.length && <div className="skeleton sk-row" />}
        </Card>

        {/* Top opportunities + growth loop stepper */}
        <Card style={{
          display: "flex", flexDirection: "column", gap: "var(--s3)",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2>Top opportunities</h2>
            <Link href="/insights" style={{
              display: "inline-flex", gap: 5, alignItems: "center",
              fontSize: "var(--fs-sm)", fontWeight: 650, color: "var(--primary)",
              textDecoration: "none",
            }}>
              All gaps <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
          {gaps.slice(0, 3).map((g: any) => (
            <div key={g.id} style={{
              display: "flex", gap: 10, alignItems: "flex-start",
              padding: "10px 12px", borderRadius: "var(--r-ctl)",
              background: "var(--bg-subtle)",
              borderLeft: `3px solid ${g.priority === "high" ? "var(--danger)" : "var(--warning)"}`,
            }}>
              <Sparkles size={14} aria-hidden="true" style={{ color: "var(--primary)", flexShrink: 0, marginTop: 2 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 650, fontSize: "var(--fs-sm)" }}>
                  {(g as any).type?.replace(/_/g, " ")}
                </div>
                <div className="muted" style={{ fontSize: "var(--fs-xs)", lineHeight: 1.4, marginTop: 2 }}>
                  {(g as any).ai_recommendation || (g as any).ai_explanation || ""}
                </div>
              </div>
            </div>
          ))}
          {!gaps.length && (
            <div className="muted" style={{ fontSize: "var(--fs-sm)", padding: "var(--s3) 0" }}>
              No gaps detected yet — run an analysis from AI Analysis.
            </div>
          )}

          {/* Growth loop as compact stepper */}
          <div>
            <div className="muted" style={{
              fontSize: "var(--fs-xs)", fontWeight: 700,
              textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6,
            }}>Growth loop</div>
            <div style={{
              display: "flex", alignItems: "center", gap: 0, flexWrap: "wrap",
            }}>
              {LOOP_STEPS.map((s, i) => (
                <span key={s} style={{ display: "inline-flex", alignItems: "center" }}>
                  <button
                    aria-label={`Step ${i + 1}: ${s}`}
                    onClick={() => setActiveStep(activeStep === i ? null : i)}
                    className="num"
                    style={{
                      fontSize: 10, padding: "4px 9px", borderRadius: 99, fontWeight: 700,
                      border: "none", cursor: "pointer", fontFamily: "inherit",
                      background: activeStep === i ? "var(--primary)" : "var(--bg-subtle)",
                      color: activeStep === i ? "var(--on-primary)" : "var(--text-muted)",
                      transition: "all var(--t-fast)",
                    }}>
                    {i + 1} {s}
                  </button>
                  {i < LOOP_STEPS.length - 1 && (
                    <span style={{
                      width: 10, height: 1.5, background: "var(--line-strong)",
                      flexShrink: 0,
                    }} aria-hidden="true" />
                  )}
                </span>
              ))}
            </div>
            {activeStep !== null && (
              <div className="fade-in secondary" style={{
                fontSize: "var(--fs-xs)", marginTop: 8, lineHeight: 1.5,
                padding: "8px 10px", borderRadius: "var(--r-ctl)",
                background: "var(--bg-subtle)",
              }}>
                <b>Step {activeStep + 1}:</b>{" "}
                {[
                  "Customers, products, and orders from every channel in one place.",
                  "SQL computes revenue, best sellers, repeat purchase — exact numbers.",
                  "7 gap types detected automatically from your real data.",
                  "AI reads real gap data (RAG) and suggests one concrete action.",
                  "You pick: win-back campaign, promo, restock, or loyalty program.",
                  "AI writes ready-to-send copy for WhatsApp, email, Instagram.",
                  "The campaign runs → orders arrive → data refreshes → loop turns again.",
                ][activeStep]}
              </div>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
