"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Sparkles, TrendingUp, ShieldCheck, MessageSquareText, BarChart3,
  ChevronRight, Store, LogIn, ArrowRight, Zap, Users, Package,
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
  { icon: TrendingUp, tint: "#ecfdf5", color: "#047857", title: "Automatic gap detection", desc: "AI reads your data and finds what's missing — piling stock, customers who never came back, or declining revenue — before you notice." },
  { icon: MessageSquareText, tint: "#fff7ed", color: "#b45309", title: "Ready-to-send campaigns", desc: "One click and AI writes WhatsApp/email/IG messages quoting your actual prices and stock. Edit, save, send." },
  { icon: ShieldCheck, tint: "#eff6ff", color: "#1d4ed8", title: "Anti-hallucination (RAG)", desc: "Numbers come from SQL over your database — AI only explains and recommends. No made-up prices or stock." },
  { icon: BarChart3, tint: "#f5f3ff", color: "#6d28d9", title: "Multi-channel dashboard", desc: "Shopee, Tokopedia, Lazada, and manual sales in one dashboard: revenue, best sellers, daily trends." },
];

function useCountUp(target: number, duration = 1400) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    let start = 0;
    const step = target / (duration / 16);
    const timer = setInterval(() => {
      start += step;
      if (start >= target) { setVal(target); clearInterval(timer); }
      else setVal(Math.floor(start));
    }, 16);
    return () => clearInterval(timer);
  }, [target, duration]);
  return val;
}

function AnimatedStat({ icon: Icon, value, label, suffix }: any) {
  const num = useCountUp(Number(value));
  return (
    <div style={{ textAlign: "center", padding: "24px 16px" }}>
      <div style={{
        width: 48, height: 48, borderRadius: 14,
        background: "rgba(255,255,255,.15)",
        display: "grid", placeItems: "center",
        margin: "0 auto 12px", color: "#fff",
      }}>
        <Icon size={22} />
      </div>
      <div style={{ fontSize: 38, fontWeight: 800, color: "#fff", letterSpacing: "-0.02em" }}>
        {num}{suffix}
      </div>
      <div style={{ fontSize: 13, color: "rgba(255,255,255,.65)", marginTop: 5 }}>{label}</div>
    </div>
  );
}

export default function LandingPage() {
  const [active, setActive] = useState(2);
  const [busy, setBusy] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem("smartcommerce_token")) window.location.href = "/dashboard";
    } catch { }
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const tryDemo = async () => {
    setBusy(true);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/auth/demo`,
        { method: "POST" }
      );
      const body = await res.json();
      if (res.ok && body.success) {
        try { localStorage.setItem("smartcommerce_token", body.data.token); } catch { }
        window.location.href = "/dashboard";
      } else {
        alert(body?.error?.message || "Demo unavailable — try signing up.");
      }
    } catch { alert("Could not reach the server."); }
    setBusy(false);
  };

  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh", overflowX: "hidden" }}>

      {/* Navbar */}
      <header style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "16px 32px",
        background: scrolled ? "rgba(255,255,255,.88)" : "transparent",
        backdropFilter: scrolled ? "blur(14px)" : "none",
        borderBottom: scrolled ? "1px solid var(--border)" : "1px solid transparent",
        position: "sticky", top: 0, zIndex: 10,
        transition: "all 0.3s",
      }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{
            width: 38, height: 38, borderRadius: 12,
            background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
            display: "grid", placeItems: "center", color: "#fff",
            boxShadow: "0 6px 16px -6px rgba(79,70,229,.5)",
          }}>
            <Sparkles size={19} />
          </div>
          <b style={{ fontSize: 16, color: "var(--text)" }}>SmartCommerce AI</b>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <Link href="/login" className="btn" style={{ textDecoration: "none" }}>
            <LogIn size={15} /> Sign in
          </Link>
          <Link href="/signup" className="btn grad" style={{ textDecoration: "none" }}>
            <Store size={15} /> Sign up free
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section style={{ maxWidth: 960, margin: "0 auto", padding: "80px 24px 48px", textAlign: "center" }}>
        <div className="scale-in" style={{
          display: "inline-flex", alignItems: "center", gap: 8,
          padding: "6px 16px", borderRadius: 999,
          background: "rgba(99,102,241,.1)", border: "1px solid rgba(99,102,241,.2)",
          color: "#4f46e5", fontSize: 12.5, fontWeight: 700, marginBottom: 24,
        }}>
          <Sparkles size={13} /> AI-powered · RAG · Anti-hallucination
        </div>

        <h1 className="fade-in" style={{
          fontSize: "clamp(30px,5vw,52px)", fontWeight: 800,
          letterSpacing: "-0.025em", lineHeight: 1.12,
          margin: "0 auto 20px", maxWidth: 720,
        }}>
          Your store grows because AI finds{" "}
          <span style={{
            background: "linear-gradient(90deg,#4f46e5,#7c3aed,#a855f7)",
            WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent",
          }}>
            what&apos;s still missing
          </span>
        </h1>

        <p className="fade-in" style={{
          fontSize: 17, color: "var(--muted)", maxWidth: 560,
          margin: "0 auto 32px", lineHeight: 1.65, animationDelay: "0.1s",
        }}>
          SmartCommerce AI reads your sales data, finds business gaps, then helps you close
          them with recommendations and campaign content — based on real data, not guesses.
        </p>

        <div className="fade-in" style={{
          display: "flex", gap: 12, justifyContent: "center",
          flexWrap: "wrap", animationDelay: "0.2s",
        }}>
          <button className="btn grad" onClick={tryDemo} disabled={busy}
            style={{ padding: "13px 24px", fontSize: 15, borderRadius: 14 }}>
            <Sparkles size={16} /> {busy ? "Loading…" : "Try the demo (data included)"}
          </button>
          <Link href="/signup" className="btn" style={{ textDecoration: "none", padding: "13px 24px", fontSize: 15, borderRadius: 14 }}>
            Build your store <ChevronRight size={16} />
          </Link>
        </div>
        <div style={{ color: "var(--faint)", fontSize: 12.5, marginTop: 14 }}>
          Demo uses sample store data · Sign up = fresh empty store · No credit card
        </div>
      </section>

      {/* Stats banner */}
      <section style={{
        background: "linear-gradient(120deg,#4f46e5,#7c3aed,#a855f7)",
        padding: "8px 24px",
      }}>
        <div style={{
          maxWidth: 760, margin: "0 auto",
          display: "grid", gridTemplateColumns: "repeat(3,1fr)",
        }}>
          <AnimatedStat icon={Users} value={7} label="Gap types detected" suffix="" />
          <AnimatedStat icon={Package} value={100} label="Data isolation tests passed" suffix="%" />
          <AnimatedStat icon={Zap} value={0} label="Hallucinated numbers" suffix="" />
        </div>
      </section>

      {/* Benefits */}
      <section style={{ maxWidth: 980, margin: "0 auto", padding: "64px 24px 56px" }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, textAlign: "center", marginBottom: 8 }}>
          What&apos;s in it for your store?
        </h2>
        <p style={{ textAlign: "center", color: "var(--muted)", fontSize: 14, marginBottom: 28 }}>
          Everything you need to grow — in one place.
        </p>
        <div className="grid cols-2 stagger">
          {BENEFITS.map((b) => (
            <div key={b.title} className="card lift" style={{ display: "flex", gap: 16 }}>
              <div style={{
                width: 48, height: 48, borderRadius: 14,
                background: b.tint, color: b.color,
                display: "grid", placeItems: "center", flexShrink: 0,
                transition: "transform 0.3s cubic-bezier(0.34,1.56,0.64,1)",
              }}
                onMouseEnter={(e) => (e.currentTarget.style.transform = "scale(1.12) rotate(-6deg)")}
                onMouseLeave={(e) => (e.currentTarget.style.transform = "")}>
                <b.icon size={22} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 15.5, marginBottom: 6 }}>{b.title}</div>
                <div style={{ color: "var(--muted)", fontSize: 13.5, lineHeight: 1.6 }}>{b.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Growth loop */}
      <section style={{
        background: "linear-gradient(120deg,#1e1b4b,#4338ca 60%,#6d28d9)",
        padding: "64px 24px",
      }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>
          <h2 style={{ fontSize: 24, fontWeight: 800, textAlign: "center", marginBottom: 8, color: "#fff" }}>
            The growth loop — how it works
          </h2>
          <p style={{ textAlign: "center", color: "rgba(255,255,255,.65)", fontSize: 13.5, marginBottom: 28 }}>
            Click each step to see what happens.
          </p>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", justifyContent: "center", marginBottom: 18 }}>
            {LOOP.map((s, i) => (
              <button key={s.label}
                aria-pressed={active === i}
                onClick={() => setActive(i)}
                style={{
                  fontSize: 12.5, padding: "7px 14px", borderRadius: 999, fontWeight: 700,
                  border: "none", cursor: "pointer", fontFamily: "inherit",
                  background: active === i ? "#fff"
                    : i >= 2 && i <= 5 ? "rgba(192,61,38,.85)"
                    : "rgba(255,255,255,.15)",
                  color: active === i ? "#4f46e5" : "#fff",
                  transition: "all 0.2s",
                  transform: active === i ? "scale(1.06)" : "scale(1)",
                }}>
                {i + 1}. {s.label}
              </button>
            ))}
          </div>
          <div key={active} className="scale-in" role="status" style={{
            background: "rgba(255,255,255,.1)", borderRadius: 16, padding: "18px 22px",
            fontSize: 14.5, lineHeight: 1.65, border: "1px solid rgba(255,255,255,.18)",
            textAlign: "center", color: "#fff", backdropFilter: "blur(8px)",
          }}>
            <b>{LOOP[active].label}:</b> {LOOP[active].desc}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section style={{ maxWidth: 680, margin: "0 auto", padding: "72px 24px", textAlign: "center" }}>
        <h2 style={{ fontSize: 26, fontWeight: 800, marginBottom: 12 }}>
          Ready to run your store with AI?
        </h2>
        <p style={{ color: "var(--muted)", fontSize: 14.5, marginBottom: 24, lineHeight: 1.6 }}>
          Sign up free, add your first products &amp; customers, and watch AI surface
          its first insight within minutes.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <Link href="/signup" className="btn grad" style={{ textDecoration: "none", padding: "13px 26px", fontSize: 15, borderRadius: 14 }}>
            <Store size={16} /> Sign up now <ArrowRight size={15} />
          </Link>
          <button className="btn" onClick={tryDemo} disabled={busy}
            style={{ padding: "13px 22px", fontSize: 15, borderRadius: 14 }}>
            <Sparkles size={15} /> {busy ? "Loading…" : "Try demo first"}
          </button>
        </div>
      </section>

      <footer style={{
        textAlign: "center", padding: "20px 24px 32px",
        color: "var(--faint)", fontSize: 12.5,
        borderTop: "1px solid var(--border)",
      }}>
        SmartCommerce AI — built for the ILMUcode: Jom Bina 2026 hackathon
      </footer>
    </div>
  );
}
