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

  useEffect(() => {
    try {
      if (localStorage.getItem("smartcommerce_token")) router.replace("/dashboard");
    } catch { }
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
        try { localStorage.setItem("smartcommerce_token", body.data.token); } catch { }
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
    <div className="scale-in" style={{
      width: "100%", maxWidth: 400, margin: "0 auto",
      background: "rgba(255,255,255,.97)",
      borderRadius: 24, padding: "36px 32px",
      boxShadow: "0 32px 80px -24px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.1)",
    }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 8 }}>
        <div style={{
          width: 48, height: 48, borderRadius: 14,
          background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
          display: "grid", placeItems: "center", color: "#fff",
          boxShadow: "0 8px 20px -8px rgba(79,70,229,.6)",
        }}>
          <Sparkles size={22} />
        </div>
        <div>
          <b style={{ fontSize: 17, color: "#1e293b" }}>SmartCommerce AI</b>
          <div style={{ fontSize: 12.5, color: "#64748b" }}>sign in to your store dashboard</div>
        </div>
      </div>

      <form onSubmit={submit} style={{ display: "grid", gap: 14, marginTop: 20 }}>
        <label className="field" htmlFor="email" style={{ color: "#475569" }}>Email
          <input
            id="email" type="email" required spellCheck={false} autoComplete="email"
            placeholder="owner@store.com"
            value={email} onChange={(e) => setEmail(e.target.value)}
            style={{ background: "#f8fafc", borderColor: "#e2e8f0", color: "#1e293b" }}
          />
        </label>

        <label className="field" htmlFor="password" style={{ color: "#475569" }}>Password
          <div style={{ position: "relative" }}>
            <input
              id="password" type={show ? "text" : "password"} required
              autoComplete="current-password"
              placeholder="your password"
              style={{ width: "100%", paddingRight: 44, background: "#f8fafc", borderColor: "#e2e8f0", color: "#1e293b" }}
              value={password} onChange={(e) => setPassword(e.target.value)}
            />
            <button type="button" aria-label={show ? "Hide password" : "Show password"}
              onClick={() => setShow(!show)}
              style={{
                position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)",
                background: "none", border: "none", cursor: "pointer", color: "#94a3b8",
                padding: 8, display: "inline-flex",
              }}>
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </label>

        {err && (
          <div role="alert" style={{
            background: "#fef2f2", color: "#dc2626",
            border: "1px solid #fecaca", borderRadius: 11,
            padding: "10px 13px", fontSize: 13, fontWeight: 600,
          }}>
            {err}
          </div>
        )}

        <button className="btn grad" type="submit" disabled={busy} style={{ padding: "12px 16px", borderRadius: 13 }}>
          {busy ? <RefreshCw size={16} className="spin" /> : <LogIn size={16} />}
          {busy ? "Checking…" : "Sign in"}
        </button>
      </form>

      <div style={{ fontSize: 13, textAlign: "center", marginTop: 18, color: "#64748b" }}>
        No account yet?{" "}
        <Link href="/signup" style={{ color: "#4f46e5", fontWeight: 700, textDecoration: "none" }}>
          Sign up free
        </Link>
      </div>
      <div style={{ fontSize: 12, textAlign: "center", marginTop: 8, color: "#94a3b8" }}>
        Just looking? Try the <b>demo</b> from the{" "}
        <Link href="/" style={{ color: "#4f46e5", textDecoration: "none" }}>home page</Link>.
      </div>
    </div>
  );
}
