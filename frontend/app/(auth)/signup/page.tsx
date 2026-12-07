"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sparkles, Eye, EyeOff, UserPlus, RefreshCw, Store } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [nameToko, setNameToko] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem("smartcommerce_token")) router.replace("/dashboard");
    } catch { /* abaikan */ }
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (password.length < 6) {
      setErr("Password minimal 6 karakter");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, name_toko: nameToko }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.success) {
        try { localStorage.setItem("smartcommerce_token", body.data.token); } catch { /* private */ }
        router.replace("/dashboard"); // toko baru — empty state onboarding menunggu
      } else {
        setErr(body?.detail?.error?.message || body?.error?.message || "Pendaftaran gagal");
      }
    } catch {
      setErr("Tidak bisa menghubungi server — coba lagi");
    }
    setBusy(false);
  };

  return (
    <div className="fade-in" style={{
      width: "100%", maxWidth: 420,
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
          <b style={{ fontSize: 17 }}>Buat akun baru</b>
          <div className="muted" style={{ fontSize: 12.5 }}>toko baru mulai dari nol — kosong dan milikmu</div>
        </div>
      </div>

      <form onSubmit={submit} style={{ display: "grid", gap: 14, marginTop: 18 }}>
        <label className="field" htmlFor="name">Nama kamu
          <input id="name" required placeholder="Zaki…" autoComplete="name"
            value={name} onChange={(e) => setName(e.target.value)} />
        </label>

        <label className="field" htmlFor="namatoko">Nama toko (opsional)
          <div style={{ position: "relative" }}>
            <Store size={15} aria-hidden="true"
              style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input id="namatoko" placeholder="Toko Baju Zaki…" autoComplete="off"
              style={{ paddingLeft: 36 }}
              value={nameToko} onChange={(e) => setNameToko(e.target.value)} />
          </div>
        </label>

        <label className="field" htmlFor="email">Email
          <input id="email" type="email" required spellCheck={false} autoComplete="email"
            placeholder="kamu@email.com…"
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>

        <label className="field" htmlFor="password">Password (min. 6 karakter)
          <div style={{ position: "relative" }}>
            <input id="password" type={show ? "text" : "password"} required
              autoComplete="new-password" placeholder="minimal 6 karakter…"
              style={{ width: "100%", paddingRight: 44 }}
              value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button"
              aria-label={show ? "Sembunyikan password" : "Tampilkan password"}
              onClick={() => setShow(!show)}
              style={{
                position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)",
                background: "none", border: "none", cursor: "pointer", color: "#64748b",
                padding: 8, display: "inline-flex",
              }}>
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
          {busy ? <RefreshCw size={16} className="pulse" aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}
          {busy ? "Mendaftarkan…" : "Daftar & mulai dari nol"}
        </button>
      </form>

      <div style={{ fontSize: 13, textAlign: "center", marginTop: 16 }}>
        Sudah punya akun? <Link href="/login" style={{ color: "var(--grad-1)", fontWeight: 700 }}>Masuk</Link>
      </div>
    </div>
  );
}
