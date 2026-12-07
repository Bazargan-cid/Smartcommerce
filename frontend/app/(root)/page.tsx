"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Sparkles, TrendingUp, ShieldCheck, MessageSquareText, BarChart3,
  ChevronRight, Store, LogIn,
} from "lucide-react";

const LOOP = [
  { label: "Store data", desc: "Customers, products, and orders from every channel live in one place." },
  { label: "Compute metrics", desc: "SQL calculates revenue, best sellers, and repeat purchase — exact numbers." },
  { label: "Detect gaps", desc: "7 kinds of business problems detected automatically: dead stock, churned customers, declining revenue." },
  { label: "AI recommends", desc: "AI reads your real data (never invents), then suggests one concrete action." },
  { label: "Owner decides", desc: "You choose: win-back campaign, promo, restock, or a loyalty program." },
  { label: "AI writes content", desc: "Ready-to-send campaign copy for WhatsApp, email, Instagram — real numbers only." },
  { label: "New orders", desc: "Campaign runs → orders come in → data refreshes → the loop turns again." },
];

const BENEFITS = [
  {
    icon: TrendingUp, tint: "#ecfdf5", color: "#047857",
    title: "Automatic gap detection",
    desc: "AI reads your data and finds what's missing — piling stock, customers who never came back, or declining revenue — before you notice.",
  },
  {
    icon: MessageSquareText, tint: "#fff7ed", color: "#b45309",
    title: "Ready-to-send campaigns",
    desc: "One click and AI writes WhatsApp/email/IG messages quoting your actual prices and stock. Edit, save, send.",
  },
  {
    icon: ShieldCheck, tint: "#eff6ff", color: "#1d4ed8",
    title: "Anti-hallucination (RAG)",
    desc: "Numbers come from SQL over your database — AI only explains and recommends. No made-up prices or stock.",
  },
  {
    icon: BarChart3, tint: "#f5f3ff", color: "#6d28d9",
    title: "Multi-channel dashboard",
    desc: "Shopee, Storepedia, Lazada, and manual sales in one dashboard: revenue, best sellers, daily trends.",
  },
];

export default function LandingPage() {
  const [active, setActive] = useState(2);
  const [busy, setBusy] = useState(false);

  // already signed in? go straight to the dashboard
  useEffect(() => {
    try {
      if (localStorage.getItem("smartcommerce_token")) window.location.href = "/dashboard";
    } catch { /* ignore */ }
  }, []);

  const tryDemo = async () => {
    setBusy(true);
    try {
      // a fresh GUEST account per session (never a shared account)
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/auth/demo`,
        { method: "POST" });
      const body = await res.json();
      if (res.ok && body.success) {
        try { localStorage.setItem("smartcommerce_token", body.data.token); } catch { /* private */ }
        window.location.href = "/dashboard";
      } else {
        alert(body?.error?.message || "Demo unavailable — try signing up.");
      }
    } catch {
      alert("Could not reach the server.");
    }
    setBusy(false);
  };

  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh" }}>
      {/* Navbar */}
      <header style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "18px 32px", background: "#fff", borderBottom: "1px solid var(--border)",
        position: "sticky", top: 0, zIndex: 10,
      }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{
            width: 38, height: 38, borderRadius: 12,
            background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
            display: "grid", placeItems: "center", color: "#fff",
          }}>
            <Sparkles size={19} aria-hidden="true" />
          </div>
          <b style={{ fontSize: 16 }}>SmartCommerce AI</b>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <Link href="/login" className="btn" style={{ textDecoration: "none" }}>
            <LogIn size={15} aria-hidden="true" /> Sign in
          </Link>
          <Link href="/signup" className="btn grad" style={{ textDecoration: "none" }}>
            <Store size={15} aria-hidden="true" /> Sign up free
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section style={{
        maxWidth: 900, margin: "0 auto", padding: "72px 24px 40px", textAlign: "center",
      }}>
        <h1 style={{
          fontSize: 42, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.15,
          margin: "0 auto 18px", maxWidth: 700, textWrap: "balance",
        }}>
          Your store grows because AI finds{" "}
          <span style={{
            background: "linear-gradient(90deg,#4f46e5,#7c3aed)",
            WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent",
          }}>what's still missing</span>
        </h1>
        <p style={{ fontSize: 17, color: "var(--muted)", maxWidth: 560, margin: "0 auto 28px", lineHeight: 1.6 }}>
          SmartCommerce AI reads your sales data, finds business gaps, then helps you close
          them with recommendations and campaign content — based on real data, not guesses.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn grad" onClick={tryDemo} disabled={busy}
            style={{ padding: "13px 22px", fontSize: 15 }}>
            <Sparkles size={16} aria-hidden="true" /> {busy ? "Loading…" : "Try the demo (data included)"}
          </button>
          <Link href="/signup" className="btn" style={{ textDecoration: "none", padding: "13px 22px", fontSize: 15 }}>
            Build your store from scratch <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>
          Demo uses sample store data • Sign up = a fresh empty store, all yours
        </div>
      </section>

      {/* Benefits */}
      <section style={{ maxWidth: 980, margin: "0 auto", padding: "24px 24px 56px" }}>
        <h2 style={{ fontSize: 22, fontWeight: 800, textAlign: "center", marginBottom: 22 }}>
          What's in it for your store?
        </h2>
        <div className="grid cols-2 stagger">
          {BENEFITS.map((b) => (
            <div key={b.title} className="card lift" style={{ display: "flex", gap: 14, textAlign: "left" }}>
              <div style={{
                width: 46, height: 46, borderRadius: 14, background: b.tint,
                color: b.color, display: "grid", placeItems: "center", flexShrink: 0,
              }}>
                <b.icon size={22} aria-hidden="true" />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 15.5, marginBottom: 5 }}>{b.title}</div>
                <div style={{ color: "var(--muted)", fontSize: 13.5, lineHeight: 1.55 }}>{b.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Growth loop */}
      <section style={{
        background: "linear-gradient(120deg,#1e1b4b,#4338ca 60%,#6d28d9)",
        padding: "56px 24px", color: "#fff",
      }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>
          <h2 style={{ fontSize: 22, fontWeight: 800, textAlign: "center", marginBottom: 8 }}>
            The growth loop — how it works
          </h2>
          <p style={{ textAlign: "center", opacity: 0.75, fontSize: 13.5, marginBottom: 24 }}>
            Click each step to see what happens.
          </p>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", justifyContent: "center", marginBottom: 16 }}>
            {LOOP.map((s, i) => (
              <button key={s.label}
                aria-label={`Step ${i + 1}: ${s.label}`}
                aria-pressed={active === i}
                onClick={() => setActive(i)}
                style={{
                  fontSize: 12.5, padding: "7px 13px", borderRadius: 99, fontWeight: 700,
                  border: "none", cursor: "pointer", fontFamily: "inherit",
                  background: active === i ? "#fff" : i >= 2 && i <= 5 ? "var(--accent)" : "rgba(255,255,255,.16)",
                  color: active === i ? "#4f46e5" : "#fff",
                }}>
                {i + 1}. {s.label}
              </button>
            ))}
          </div>
          <div key={active} className="fade-in" role="status" style={{
            background: "rgba(255,255,255,.12)", borderRadius: 14, padding: "16px 20px",
            fontSize: 14.5, lineHeight: 1.6, border: "1px solid rgba(255,255,255,.2)",
            textAlign: "center",
          }}>
            <b>{LOOP[active].label}:</b> {LOOP[active].desc}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section style={{ maxWidth: 680, margin: "0 auto", padding: "64px 24px", textAlign: "center" }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 10 }}>
          Ready to run your store with AI?
        </h2>
        <p className="muted" style={{ fontSize: 14.5, marginBottom: 22 }}>
          Sign up free, add your first products &amp; customers, and watch AI surface
          its first insight within minutes.
        </p>
        <Link href="/signup" className="btn grad" style={{ textDecoration: "none", padding: "13px 24px", fontSize: 15 }}>
          <Store size={16} aria-hidden="true" /> Sign up now
        </Link>
      </section>

      <footer style={{ textAlign: "center", padding: "20px 24px 32px", color: "var(--faint)", fontSize: 12.5 }}>
        SmartCommerce AI — built for the ILMUcode: Jom Bina 2026 hackathon
      </footer>
    </div>
  );
}
