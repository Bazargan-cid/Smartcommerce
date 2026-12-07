"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sparkles, Eye, EyeOff, LogIn, RefreshCw } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  // already has a token -> straight to the dashboard
  useEffect(() => {
    try {
      if (localStorage.getItem("smartcommerce_token")) router.replace("/dashboard");
    } catch { /* ignore */ }
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const res = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.success) {
        try { localStorage.setItem("smartcommerce_token", body.data.token); } catch { /* private mode */ }
        router.replace("/dashboard");
      } else {
        setErr(body?.detail?.error?.message || body?.error?.message || "Email or password is incorrect");
      }
    } catch {
      setErr("Could not reach the server — try again");
    }
    setBusy(false);
  };

  return (
    <div className="fade-in" style={{
      width: "100%", maxWidth: 400,
      background: "#fff", borderRadius: 22, padding: "34px 30px",
      boxShadow: "0 32px 64px -24px rgba(0,0,0,.45)",
    }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 6 }}>
        <div style={{
          width: 46, height: 46, borderRadius: 14,
          background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
          display: "grid", placeItems: "center", color: "#fff",
        }}>
          <Sparkles size={22} aria-hidden="true" />
        </div>
        <div>
          <b style={{ fontSize: 17 }}>SmartCommerce AI</b>
          <div className="muted" style={{ fontSize: 12.5 }}>sign in to your store dashboard</div>
        </div>
      </div>

      <form onSubmit={submit} style={{ display: "grid", gap: 14, marginTop: 18 }}>
        <label className="field" htmlFor="email">Email
          <input
            id="email" type="email" required spellCheck={false} autoComplete="email"
            placeholder="owner@store.com…"
            value={email} onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        <label className="field" htmlFor="password">Password
          <div style={{ position: "relative" }}>
            <input
              id="password" type={show ? "text" : "password"} required
              autoComplete="current-password"
              placeholder="your password…"
              style={{ width: "100%", paddingRight: 44 }}
              value={password} onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              aria-label={show ? "Hide password" : "Show password"}
              onClick={() => setShow(!show)}
              style={{
                position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)",
                background: "none", border: "none", cursor: "pointer", color: "#64748b",
                padding: 8, display: "inline-flex",
              }}
            >
              {show ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
            </button>
          </div>
        </label>

        {err && (
          <div role="alert" style={{
            background: "var(--danger-soft)", color: "var(--danger)",
            border: "1px solid #fecaca", borderRadius: 11,
            padding: "10px 13px", fontSize: 13, fontWeight: 600,
          }}>
            {err}
          </div>
        )}

        <button className="btn grad" type="submit" disabled={busy} style={{ padding: "12px 16px" }}>
          {busy ? <RefreshCw size={16} className="pulse" aria-hidden="true" /> : <LogIn size={16} aria-hidden="true" />}
          {busy ? "Checking…" : "Sign in"}
        </button>
      </form>

      <div style={{ fontSize: 13, textAlign: "center", marginTop: 16 }}>
        No account yet? <Link href="/signup" style={{ color: "var(--grad-1)", fontWeight: 700 }}>Sign up free</Link>
      </div>
      <div className="muted" style={{ fontSize: 12, textAlign: "center", marginTop: 8 }}>
        Just looking? Try the <b>demo</b> from the home page.
      </div>
    </div>
  );
}
