"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Sparkles, TrendingUp, ShieldCheck, MessageSquareText, BarChart3,
  ChevronRight, Store, LogIn,
} from "lucide-react";

const LOOP = [
  { label: "Data toko", desc: "Pelanggan, produk, dan order dari semua channel masuk ke satu tempat." },
  { label: "Hitung metrik", desc: "SQL menghitung revenue, produk terlaris, repeat purchase — angka pasti." },
  { label: "Deteksi gap", desc: "7 jenis masalah bisnis terdeteksi otomatis: stok mati, pelanggan hilang, revenue turun." },
  { label: "AI merekomendasikan", desc: "AI membaca data nyatamu (bukan mengarang), lalu menyarankan tindakan konkret." },
  { label: "Owner pilih", desc: "Kamu putuskan: kampanye win-back, promo, restock, atau program loyalitas." },
  { label: "AI buat konten", desc: "Konten kampanye siap kirim untuk WhatsApp, email, Instagram — angka nyata saja." },
  { label: "Order baru", desc: "Kampanye jalan → order datang → data terbarui → lingkaran berputar lagi." },
];

const BENEFITS = [
  {
    icon: TrendingUp, tint: "#ecfdf5", color: "#047857",
    title: "Deteksi gap otomatis",
    desc: "AI membaca datamu dan menemukan apa yang kurang: stok menumpuk, pelanggan tidak kembali, atau revenue menurun — sebelum kamu sadar.",
  },
  {
    icon: MessageSquareText, tint: "#fff7ed", color: "#b45309",
    title: "Konten kampanye siap kirim",
    desc: "Sekali klik, AI menulis pesan WhatsApp/email/IG yang menyebut harga dan stok produkmu yang sebenarnya. Edit, simpan, kirim.",
  },
  {
    icon: ShieldCheck, tint: "#eff6ff", color: "#1d4ed8",
    title: "Anti-halusinasi (RAG)",
    desc: "Angka dihitung SQL dari databasemu — AI hanya menjelaskan dan merekomendasikan. Tidak ada harga atau stok karangan.",
  },
  {
    icon: BarChart3, tint: "#f5f3ff", color: "#6d28d9",
    title: "Dashboard multi-channel",
    desc: "Shopee, Tokopedia, Lazada, dan penjualan manual dalam satu dashboard: revenue, produk terlaris, tren harian.",
  },
];

export default function LandingPage() {
  const [active, setActive] = useState(2);
  const [busy, setBusy] = useState(false);

  // sudah login? langsung ke dashboard
  useEffect(() => {
    try {
      if (localStorage.getItem("smartcommerce_token")) window.location.href = "/dashboard";
    } catch { /* abaikan */ }
  }, []);

  const cobaDemo = async () => {
    setBusy(true);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/auth/login`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "owner@smartcommerce.test", password: "demo123" }),
        });
      const body = await res.json();
      if (res.ok && body.success) {
        try { localStorage.setItem("smartcommerce_token", body.data.token); } catch { /* private */ }
        window.location.href = "/dashboard";
      } else {
        alert("Akun demo belum aktif — daftar dulu ya.");
      }
    } catch {
      alert("Tidak bisa menghubungi server.");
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
            <LogIn size={15} aria-hidden="true" /> Masuk
          </Link>
          <Link href="/signup" className="btn grad" style={{ textDecoration: "none" }}>
            <Store size={15} aria-hidden="true" /> Daftar gratis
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
          Tokomu bertumbuh karena AI menemukan{" "}
          <span style={{
            background: "linear-gradient(90deg,#4f46e5,#7c3aed)",
            WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent",
          }}>apa yang masih kurang</span>
        </h1>
        <p style={{ fontSize: 17, color: "var(--muted)", maxWidth: 560, margin: "0 auto 28px", lineHeight: 1.6 }}>
          SmartCommerce AI membaca data penjualanmu, menemukan gap bisnis, lalu membantu
          menutupnya dengan rekomendasi dan konten kampanye — berbasis data nyata, bukan tebakan.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn grad" onClick={cobaDemo} disabled={busy}
            style={{ padding: "13px 22px", fontSize: 15 }}>
            <Sparkles size={16} aria-hidden="true" /> {busy ? "Memuat…" : "Coba demo (data siap)"}
          </button>
          <Link href="/signup" className="btn" style={{ textDecoration: "none", padding: "13px 22px", fontSize: 15 }}>
            Buat tokomu dari nol <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>
          Demo pakai data toko contoh • Daftar = toko baru mulai kosong, milikmu sendiri
        </div>
      </section>

      {/* Manfaat */}
      <section style={{ maxWidth: 980, margin: "0 auto", padding: "24px 24px 56px" }}>
        <h2 style={{ fontSize: 22, fontWeight: 800, textAlign: "center", marginBottom: 22 }}>
          Apa gunanya buat tokomu?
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

      {/* Lingkaran pertumbuhan interaktif */}
      <section style={{
        background: "linear-gradient(120deg,#1e1b4b,#4338ca 60%,#6d28d9)",
        padding: "56px 24px", color: "#fff",
      }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>
          <h2 style={{ fontSize: 22, fontWeight: 800, textAlign: "center", marginBottom: 8 }}>
            Lingkaran pertumbuhan — cara kerjanya
          </h2>
          <p style={{ textAlign: "center", opacity: 0.75, fontSize: 13.5, marginBottom: 24 }}>
            Klik tiap langkah untuk melihat apa yang terjadi.
          </p>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", justifyContent: "center", marginBottom: 16 }}>
            {LOOP.map((s, i) => (
              <button key={s.label}
                aria-label={`Langkah ${i + 1}: ${s.label}`}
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

      {/* CTA akhir */}
      <section style={{ maxWidth: 680, margin: "0 auto", padding: "64px 24px", textAlign: "center" }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 10 }}>
          Siap bikin tokomu jalan dengan AI?
        </h2>
        <p className="muted" style={{ fontSize: 14.5, marginBottom: 22 }}>
          Daftar gratis, tambah produk & pelanggan pertamamu, dan lihat AI menemukan
          insight pertama dalam hitungan menit.
        </p>
        <Link href="/signup" className="btn grad" style={{ textDecoration: "none", padding: "13px 24px", fontSize: 15 }}>
          <Store size={16} aria-hidden="true" /> Daftar sekarang
        </Link>
      </section>

      <footer style={{ textAlign: "center", padding: "20px 24px 32px", color: "var(--faint)", fontSize: 12.5 }}>
        SmartCommerce AI — dibuat untuk hackathon ILMUcode: Jom Bina 2026
      </footer>
    </div>
  );
}
