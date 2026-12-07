"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, Users, Package, ShoppingCart, PieChart,
  Sparkles, Menu, LogOut,
} from "lucide-react";
import { Toaster } from "sonner";
import { getToken, clearToken } from "@/lib/auth";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/products", label: "Products", icon: Package },
  { href: "/orders", label: "Orders", icon: ShoppingCart },
  { href: "/segmentation", label: "Segments", icon: PieChart },
  { href: "/insights", label: "AI Analysis", icon: Sparkles, badge: true },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [gapCount, setGapCount] = useState<number | null>(null);
  const [user, setUser] = useState<{ name: string; role: string } | null>(null);
  const [ready, setReady] = useState(false);

  // AuthGate: tanpa token -> /login tanpa berkedip konten
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    setReady(true);
    // ambil data user untuk nama di sapaan
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/auth/me`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((b) => setUser(b?.data))
      .catch(() => { /* api() akan handle 401 redirect */ });
  }, [router]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/insights`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((b) => setGapCount(b?.data?.gaps?.length ?? 0))
      .catch(() => {});  // gap count opsional — diam di shell agar tidak spam toast
  }, [path]);

  const logout = () => {
    clearToken();
    router.replace("/login");
  };

  if (!ready) {
    // mencegah berkedip konten sebelum auth dipastikan
    return <div style={{ minHeight: "100vh", background: "#f6f7fb" }} />;
  }

  return (
    <>
      <a
        href="#konten"
        style={{ position: "absolute", left: -9999, top: 0, zIndex: 100,
                 background: "#fff", padding: "10px 16px", borderRadius: 8, fontWeight: 700 }}
      >
        Skip to content
      </a>
      <div className="shell">
        <aside className={`sidebar ${open ? "open" : ""}`}>
          <div className="logo">
            <div className="mark"><Sparkles size={19} aria-hidden="true" /></div>
            <div><b>SmartCommerce AI</b><span>online market solution</span></div>
          </div>
          <nav className="nav" aria-label="Main navigation" onClick={() => setOpen(false)}>
            {NAV.map((n) => {
              const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} className={active ? "active" : ""}>
                  <n.icon size={17} aria-hidden="true" />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span className="badge-count num" aria-label={`${gapCount} gaps detected`}>
                      {gapCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          {user && (
            <div style={{ marginTop: "auto", padding: "10px 8px 0", borderTop: "1px solid rgba(255,255,255,.12)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 6px" }}>
                <div style={{
                  width: 34, height: 34, borderRadius: 99, flexShrink: 0,
                  background: "linear-gradient(135deg,#b23a24,#9c3120)", color: "#fff",
                  display: "grid", placeItems: "center", fontWeight: 800, fontSize: 13,
                }}>
                  {(user.name || "U")[0].toUpperCase()}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: "#fff", fontWeight: 700, fontSize: 13,
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {user.name}
                  </div>
                  <div style={{ color: "#a5b4fc", fontSize: 11 }}>{user.role}</div>
                </div>
                <button
                  onClick={logout}
                  aria-label="Sign out"
                  title="Sign out"
                  style={{
                    marginLeft: "auto", background: "rgba(255,255,255,.1)", border: "none",
                    color: "#c7d2fe", cursor: "pointer", borderRadius: 9, padding: 7,
                    display: "inline-flex",
                  }}
                >
                  <LogOut size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </aside>
        <div className={`backdrop ${open ? "show" : ""}`} onClick={() => setOpen(false)} />
        <main className="content" id="konten">
          <button
            className="btn ghost menu-btn"
            onClick={() => setOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu size={18} aria-hidden="true" />
          </button>
          <div key={path} className="fade-in">{children}</div>
        </main>
      </div>
      <Toaster position="top-right" richColors aria-live="polite" />
    </>
  );
}
