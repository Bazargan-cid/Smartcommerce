"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  LayoutDashboard, Users, Package, ShoppingCart, PieChart,
  Sparkles, Menu, LogOut, Sun, Moon, Search, X, Command, ChevronDown,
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

const SEARCH_LINKS = NAV.map((n) => ({ label: n.label, href: n.href }));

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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [gapCount, setGapCount] = useState<number | null>(null);
  const [user, setUser] = useState<{ name: string; store_name?: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    setReady(true);
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/auth/me`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    }).then((r) => (r.ok ? r.json() : Promise.reject())).then((b) => setUser(b?.data)).catch(() => {});
  }, [router]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/insights`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json()).then((b) => setGapCount(b?.data?.gaps?.length ?? b?.gaps?.length ?? 0)).catch(() => {});
  }, [path]);

  // Ctrl+K
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); setSearchOpen((v) => !v); }
      if (e.key === "Escape") { setSearchOpen(false); setUserMenuOpen(false); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => { if (searchOpen) setTimeout(() => searchRef.current?.focus(), 50); }, [searchOpen]);

  // close user menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = SEARCH_LINKS.filter((l) => l.label.toLowerCase().includes(searchQ.toLowerCase()));
  const logout = () => { clearToken(); router.replace("/login"); };

  if (!ready) return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "grid", placeItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        <div style={{ width: 44, height: 44, borderRadius: 13, background: "linear-gradient(135deg,#4f46e5,#7c3aed)", display: "grid", placeItems: "center", color: "#fff" }}>
          <Sparkles size={22} className="pulse" />
        </div>
        <div style={{ color: "var(--muted)", fontSize: 13 }}>Loading…</div>
      </div>
    </div>
  );

  return (
    <>
      <a href="#konten" style={{ position: "absolute", left: -9999, top: 0, zIndex: 100, background: "#fff", padding: "10px 16px", borderRadius: 8, fontWeight: 700 }}>
        Skip to content
      </a>

      {/* ── TOP NAVBAR ── */}
      <header style={{
        position: "sticky", top: 0, zIndex: 30,
        background: "var(--card)",
        borderBottom: "1px solid var(--border)",
        boxShadow: "0 1px 0 var(--border)",
      }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 24px", height: 58, display: "flex", alignItems: "center", gap: 16 }}>

          {/* Logo */}
          <Link href="/dashboard" style={{ display: "flex", alignItems: "center", gap: 9, textDecoration: "none", flexShrink: 0 }}>
            <div style={{ width: 32, height: 32, borderRadius: 9, background: "linear-gradient(135deg,#4f46e5,#7c3aed)", display: "grid", placeItems: "center", color: "#fff", boxShadow: "0 4px 10px -4px rgba(79,70,229,.5)" }}>
              <Sparkles size={16} />
            </div>
            <span style={{ fontWeight: 800, fontSize: 14.5, color: "var(--text)", letterSpacing: "-0.01em" }}>SmartCommerce</span>
          </Link>

          {/* Desktop nav */}
          <nav style={{ display: "flex", alignItems: "center", gap: 2, flex: 1 }} className="desktop-nav">
            {NAV.map((n) => {
              const active = path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} style={{
                  display: "flex", alignItems: "center", gap: 6,
                  padding: "6px 12px", borderRadius: 9,
                  textDecoration: "none", fontWeight: 600, fontSize: 13.5,
                  color: active ? "#4f46e5" : "var(--muted)",
                  background: active ? "rgba(99,102,241,.1)" : "transparent",
                  transition: "all 0.15s", position: "relative",
                }}
                  onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = "rgba(99,102,241,.06)"; }}
                  onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
                >
                  <n.icon size={15} />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span style={{ background: "#c03d26", color: "#fff", minWidth: 18, height: 18, borderRadius: 999, display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700, padding: "0 5px" }}>
                      {gapCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* Right side */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", flexShrink: 0 }}>
            {/* Search trigger */}
            <button onClick={() => setSearchOpen(true)} style={{
              display: "flex", alignItems: "center", gap: 8,
              padding: "6px 12px", borderRadius: 9,
              border: "1.5px solid var(--border)", background: "var(--bg)",
              color: "var(--faint)", cursor: "pointer", fontSize: 13,
              transition: "all 0.15s",
            }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#6366f1"; e.currentTarget.style.color = "#6366f1"; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--faint)"; }}
            >
              <Search size={14} />
              <span className="search-hint">Search…</span>
              <kbd style={{ marginLeft: 4 }}><Command size={9} />K</kbd>
            </button>

            {/* Dark mode toggle */}
            <button onClick={toggle} aria-label="Toggle dark mode" style={{
              width: 36, height: 36, borderRadius: 9, border: "1.5px solid var(--border)",
              background: "var(--bg)", display: "grid", placeItems: "center",
              cursor: "pointer", color: "var(--muted)", transition: "all 0.15s",
            }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#6366f1"; e.currentTarget.style.color = "#6366f1"; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--muted)"; }}
            >
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            {/* User menu */}
            {user && (
              <div ref={userMenuRef} style={{ position: "relative" }}>
                <button onClick={() => setUserMenuOpen((v) => !v)} style={{
                  display: "flex", alignItems: "center", gap: 8,
                  padding: "5px 10px 5px 5px", borderRadius: 10,
                  border: "1.5px solid var(--border)", background: "var(--bg)",
                  cursor: "pointer", transition: "all 0.15s",
                }}
                  onMouseEnter={(e) => e.currentTarget.style.borderColor = "#6366f1"}
                  onMouseLeave={(e) => { if (!userMenuOpen) e.currentTarget.style.borderColor = "var(--border)"; }}
                >
                  <div style={{ width: 28, height: 28, borderRadius: 8, background: "linear-gradient(135deg,#b23a24,#9c3120)", color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 12 }}>
                    {(user.name || "U")[0].toUpperCase()}
                  </div>
                  <div style={{ textAlign: "left" }}>
                    <div style={{ fontWeight: 700, fontSize: 12.5, color: "var(--text)", lineHeight: 1.2 }}>{user.name}</div>
                    {user.store_name && <div style={{ fontSize: 11, color: "var(--faint)" }}>{user.store_name}</div>}
                  </div>
                  <ChevronDown size={13} style={{ color: "var(--faint)", transition: "transform 0.2s", transform: userMenuOpen ? "rotate(180deg)" : "" }} />
                </button>

                {userMenuOpen && (
                  <div className="scale-in" style={{
                    position: "absolute", top: "calc(100% + 8px)", right: 0,
                    background: "var(--card)", border: "1px solid var(--border)",
                    borderRadius: 12, boxShadow: "0 8px 24px rgba(0,0,0,.12)",
                    minWidth: 180, overflow: "hidden", zIndex: 50,
                  }}>
                    <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{user.name}</div>
                      {user.store_name && <div style={{ fontSize: 12, color: "var(--faint)" }}>{user.store_name}</div>}
                    </div>
                    <button onClick={logout} style={{
                      width: "100%", display: "flex", alignItems: "center", gap: 9,
                      padding: "11px 14px", background: "none", border: "none",
                      cursor: "pointer", color: "var(--danger)", fontWeight: 600, fontSize: 13,
                      fontFamily: "inherit", transition: "background 0.15s",
                    }}
                      onMouseEnter={(e) => e.currentTarget.style.background = "var(--danger-soft)"}
                      onMouseLeave={(e) => e.currentTarget.style.background = "none"}
                    >
                      <LogOut size={14} /> Sign out
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Mobile hamburger */}
            <button className="btn ghost menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile drawer */}
      <div className={`backdrop ${mobileOpen ? "show" : ""}`} onClick={() => setMobileOpen(false)} />
      {mobileOpen && (
        <div style={{
          position: "fixed", top: 0, left: 0, width: 260, height: "100vh",
          background: "linear-gradient(180deg,#1e1b4b,#312e81)",
          zIndex: 40, padding: "22px 14px", display: "flex", flexDirection: "column",
          transform: "translateX(0)", animation: "slideRight 0.25s ease",
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, padding: "0 6px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <div style={{ width: 32, height: 32, borderRadius: 9, background: "linear-gradient(135deg,#4f46e5,#7c3aed)", display: "grid", placeItems: "center", color: "#fff" }}>
                <Sparkles size={16} />
              </div>
              <span style={{ fontWeight: 800, fontSize: 14, color: "#fff" }}>SmartCommerce</span>
            </div>
            <button onClick={() => setMobileOpen(false)} style={{ background: "none", border: "none", color: "#a5b4fc", cursor: "pointer", display: "flex" }}>
              <X size={18} />
            </button>
          </div>
          <nav style={{ display: "grid", gap: 3 }}>
            {NAV.map((n) => {
              const active = path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} onClick={() => setMobileOpen(false)} style={{
                  display: "flex", alignItems: "center", gap: 11,
                  padding: "10px 12px", borderRadius: 12,
                  color: active ? "#fff" : "#c7d2fe", textDecoration: "none",
                  fontWeight: 600, fontSize: 13.5,
                  background: active ? "linear-gradient(90deg,#4f46e5,#7c3aed)" : "transparent",
                  transition: "background 0.15s",
                }}>
                  <n.icon size={17} />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span style={{ marginLeft: "auto", background: "#c03d26", color: "#fff", minWidth: 20, height: 20, borderRadius: 999, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700, padding: "0 6px" }}>
                      {gapCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div style={{ marginTop: "auto", borderTop: "1px solid rgba(255,255,255,.1)", paddingTop: 12 }}>
            <button onClick={toggle} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", background: "none", border: "none", color: "#a5b4fc", cursor: "pointer", padding: "8px 12px", borderRadius: 10, fontFamily: "inherit", fontSize: 13, fontWeight: 600 }}>
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
            {user && (
              <button onClick={logout} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", background: "none", border: "none", color: "#fca5a5", cursor: "pointer", padding: "8px 12px", borderRadius: 10, fontFamily: "inherit", fontSize: 13, fontWeight: 600 }}>
                <LogOut size={15} /> Sign out
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main content */}
      <main id="konten" style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 24px" }}>
        <div key={path} className="fade-in">{children}</div>
      </main>

      {/* Global search modal */}
      {searchOpen && (
        <>
          <div className="backdrop show" onClick={() => setSearchOpen(false)} />
          <div className="scale-in" style={{
            position: "fixed", top: "18%", left: "50%", transform: "translateX(-50%)",
            width: 500, maxWidth: "92vw",
            background: "var(--card)", borderRadius: 18, zIndex: 60,
            boxShadow: "0 24px 64px rgba(0,0,0,.2)", border: "1px solid var(--border)", overflow: "hidden",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid var(--border)" }}>
              <Search size={16} style={{ color: "var(--faint)", flexShrink: 0 }} />
              <input ref={searchRef} value={searchQ} onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search pages…"
                style={{ border: "none", background: "transparent", flex: 1, fontSize: 15, outline: "none", color: "var(--text)" }} />
              <button onClick={() => { setSearchOpen(false); setSearchQ(""); }} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--faint)", display: "flex" }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: "8px 10px 10px" }}>
              {filtered.map((l) => (
                <Link key={l.href} href={l.href} onClick={() => { setSearchOpen(false); setSearchQ(""); }}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, textDecoration: "none", color: "var(--text)", fontWeight: 600, fontSize: 14, transition: "background 0.15s" }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(99,102,241,.08)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  {l.label}
                </Link>
              ))}
              {filtered.length === 0 && <div style={{ padding: "20px", textAlign: "center", color: "var(--faint)", fontSize: 13 }}>No pages found</div>}
            </div>
          </div>
        </>
      )}

      <Toaster position="top-right" richColors />
    </>
  );
}
