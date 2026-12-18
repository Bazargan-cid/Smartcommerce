"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  LayoutDashboard, Users, Package, ShoppingCart, PieChart,
  Sparkles, Menu, LogOut, Sun, Moon, Search, X, Command,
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

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const saved = localStorage.getItem("sc_theme") as "light" | "dark" | null;
    const preferred = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const t = saved || preferred;
    setTheme(t);
    document.documentElement.setAttribute("data-theme", t);
  }, []);
  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("sc_theme", next);
      return next;
    });
  }, []);
  return { theme, toggle };
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [gapCount, setGapCount] = useState<number | null>(null);
  const [user, setUser] = useState<{ name: string; role: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    setReady(true);
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/auth/me`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((b) => setUser(b?.data))
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/insights`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((b) => setGapCount(b?.data?.gaps?.length ?? b?.gaps?.length ?? 0))
      .catch(() => {});
  }, [path]);

  // Ctrl+K / Cmd+K global search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (searchOpen) setTimeout(() => searchRef.current?.focus(), 50);
  }, [searchOpen]);

  const SEARCH_LINKS = [
    { label: "Dashboard", href: "/dashboard" },
    { label: "Customers", href: "/customers" },
    { label: "Products", href: "/products" },
    { label: "Orders", href: "/orders" },
    { label: "Segments", href: "/segmentation" },
    { label: "AI Analysis", href: "/insights" },
  ];
  const filtered = SEARCH_LINKS.filter((l) =>
    l.label.toLowerCase().includes(searchQ.toLowerCase())
  );

  const logout = () => { clearToken(); router.replace("/login"); };

  if (!ready) return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "grid", placeItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        <div style={{
          width: 44, height: 44, borderRadius: 13,
          background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
          display: "grid", placeItems: "center", color: "#fff",
        }}>
          <Sparkles size={22} className="pulse" />
        </div>
        <div style={{ color: "var(--muted)", fontSize: 13 }}>Loading…</div>
      </div>
    </div>
  );

  return (
    <>
      <a href="#konten" style={{
        position: "absolute", left: -9999, top: 0, zIndex: 100,
        background: "#fff", padding: "10px 16px", borderRadius: 8, fontWeight: 700,
      }}>Skip to content</a>

      <div className="shell">
        <aside className={`sidebar ${open ? "open" : ""}`}>
          <div className="logo">
            <div className="mark"><Sparkles size={19} aria-hidden="true" /></div>
            <div>
              <b>SmartCommerce</b>
              <span>AI · online market</span>
            </div>
          </div>

          <nav className="nav" aria-label="Main navigation" onClick={() => setOpen(false)}>
            {NAV.map((n) => {
              const active = path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} className={active ? "active" : ""}>
                  <n.icon size={17} aria-hidden="true" />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span className="badge-count num" aria-label={`${gapCount} gaps`}>{gapCount}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="sidebar-footer">
            {/* Dark mode toggle */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 6px 10px" }}>
              <span style={{ fontSize: 12, color: "#a5b4fc", fontWeight: 600 }}>
                {theme === "dark" ? "Dark mode" : "Light mode"}
              </span>
              <button
                className="theme-toggle"
                onClick={toggle}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              >
                <div className="knob">
                  {theme === "dark" ? <Moon size={10} /> : <Sun size={10} color="#f59e0b" />}
                </div>
              </button>
            </div>

            {user && (
              <div className="user-row">
                <div className="user-avatar">{(user.name || "U")[0].toUpperCase()}</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="user-name">{user.name}</div>
                  <div className="user-role">{user.role}</div>
                </div>
                <button
                  onClick={logout}
                  aria-label="Sign out"
                  style={{
                    background: "rgba(255,255,255,.1)", border: "none",
                    color: "#c7d2fe", cursor: "pointer", borderRadius: 9, padding: 7,
                    display: "inline-flex", transition: "background 0.15s",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,.2)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(255,255,255,.1)")}
                >
                  <LogOut size={15} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </aside>

        <div className={`backdrop ${open ? "show" : ""}`} onClick={() => setOpen(false)} />

        <main className="content" id="konten">
          {/* Top action bar */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
            <button className="btn ghost menu-btn" onClick={() => setOpen(true)} aria-label="Open menu">
              <Menu size={18} />
            </button>
            <button
              className="search-bar"
              style={{ flex: 1, maxWidth: 320, cursor: "pointer" }}
              onClick={() => setSearchOpen(true)}
              aria-label="Search pages (Ctrl+K)"
            >
              <Search size={15} style={{ color: "var(--faint)", flexShrink: 0 }} />
              <span style={{ color: "var(--faint)", fontSize: 13 }}>Search pages…</span>
              <kbd style={{ marginLeft: "auto" }}><Command size={9} />K</kbd>
            </button>
          </div>

          <div key={path} className="fade-in">{children}</div>
        </main>
      </div>

      {/* Global search modal */}
      {searchOpen && (
        <>
          <div className="backdrop show" onClick={() => setSearchOpen(false)} />
          <div className="scale-in" style={{
            position: "fixed", top: "20%", left: "50%", transform: "translateX(-50%)",
            width: 480, maxWidth: "92vw", background: "var(--card)",
            borderRadius: 18, zIndex: 60,
            boxShadow: "0 24px 64px rgba(0,0,0,.2)",
            border: "1px solid var(--border)", overflow: "hidden",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid var(--border)" }}>
              <Search size={16} style={{ color: "var(--faint)" }} />
              <input
                ref={searchRef}
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search pages…"
                style={{ border: "none", background: "transparent", flex: 1, fontSize: 15, outline: "none", color: "var(--text)" }}
              />
              <button onClick={() => setSearchOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--faint)", display: "flex" }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: "8px 10px 10px" }}>
              {filtered.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => { setSearchOpen(false); setSearchQ(""); }}
                  style={{
                    display: "flex", alignItems: "center", gap: 10,
                    padding: "10px 12px", borderRadius: 10,
                    textDecoration: "none", color: "var(--text)", fontWeight: 600, fontSize: 14,
                    transition: "background 0.15s",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(99,102,241,.08)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  {l.label}
                </Link>
              ))}
              {filtered.length === 0 && (
                <div style={{ padding: "20px", textAlign: "center", color: "var(--faint)", fontSize: 13 }}>
                  No pages found
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <Toaster position="top-right" richColors aria-live="polite" />
    </>
  );
}
