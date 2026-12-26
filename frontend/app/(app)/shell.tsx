"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  LayoutDashboard, Users, Package, ShoppingCart, PieChart,
  Sparkles, Menu, LogOut, Store, Sun, Moon, Search, X, Command, ChevronDown,
} from "lucide-react";
import { Toaster } from "sonner";
import { getToken, clearToken } from "@/lib/auth";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/products", label: "Products", icon: Package },
  { href: "/orders", label: "Orders", icon: ShoppingCart },
  { href: "/channels", label: "Channels", icon: Store },
  { href: "/segmentation", label: "Segments", icon: PieChart },
  { href: "/insights", label: "AI Analysis", icon: Sparkles, badge: true },
];

function useTheme() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    const saved = localStorage.getItem("sc_theme") as "dark" | "light" | null;
    const t = saved || "dark";
    setTheme(t);
    document.documentElement.setAttribute("data-theme", t);
  }, []);
  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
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
  const [scrolled, setScrolled] = useState(false);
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

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 4);
    window.addEventListener("scroll", fn, { passive: true });
    return () => window.removeEventListener("scroll", fn);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); setSearchOpen((v) => !v); }
      if (e.key === "Escape") { setSearchOpen(false); setUserMenuOpen(false); setMobileOpen(false); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => { if (searchOpen) setTimeout(() => searchRef.current?.focus(), 50); }, [searchOpen]);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const filtered = NAV.filter((l) => l.label.toLowerCase().includes(searchQ.toLowerCase()));
  const logout = () => { clearToken(); router.replace("/login"); };

  if (!ready) return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "grid", placeItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        <div style={{
          width: 48, height: 48, borderRadius: 14,
          background: "linear-gradient(135deg,#00d4aa,#0ea5e9)",
          display: "grid", placeItems: "center", color: "#fff",
          boxShadow: "0 0 32px rgba(0,212,170,.4)",
          animation: "float 2s ease-in-out infinite",
        }}>
          <Sparkles size={22} />
        </div>
        <div style={{ color: "var(--text-2)", fontSize: 13, fontWeight: 600, letterSpacing: ".04em" }}>LOADING</div>
        <div style={{ display: "flex", gap: 5 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{
              width: 5, height: 5, borderRadius: "50%",
              background: "var(--brand)",
              animation: `pulseSoft 1s ease-in-out ${i * 0.15}s infinite`,
            }} />
          ))}
        </div>
      </div>
    </div>
  );

  const isDark = theme === "dark";

  return (
    <>
      <a href="#konten" style={{ position: "absolute", left: -9999, top: 0, zIndex: 100, background: "#fff", padding: "10px 16px", borderRadius: 8, fontWeight: 700 }}>
        Skip to content
      </a>

      {/* ── NAVBAR ── */}
      <header style={{
        position: "sticky", top: 0, zIndex: 30,
        background: scrolled
          ? isDark ? "rgba(6,11,20,.9)" : "rgba(240,244,248,.9)"
          : isDark ? "rgba(6,11,20,.6)" : "rgba(240,244,248,.8)",
        backdropFilter: "blur(20px) saturate(160%)",
        borderBottom: `1px solid ${scrolled ? "rgba(0,212,170,.12)" : "var(--border)"}`,
        boxShadow: scrolled ? "0 4px 24px rgba(0,0,0,.3)" : "none",
        transition: "all 0.25s ease",
      }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 24px", height: 58, display: "flex", alignItems: "center", gap: 12 }}>

          {/* Logo */}
          <Link href="/dashboard" style={{ display: "flex", alignItems: "center", gap: 9, textDecoration: "none", flexShrink: 0, marginRight: 8 }}>
            <div style={{
              width: 32, height: 32, borderRadius: 9,
              background: "linear-gradient(135deg,#00d4aa,#0ea5e9)",
              display: "grid", placeItems: "center", color: "#fff",
              boxShadow: "0 0 16px rgba(0,212,170,.35)",
              transition: "box-shadow 0.3s, transform 0.3s",
            }}
              onMouseEnter={(e) => { e.currentTarget.style.boxShadow = "0 0 28px rgba(0,212,170,.6)"; e.currentTarget.style.transform = "scale(1.08)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.boxShadow = "0 0 16px rgba(0,212,170,.35)"; e.currentTarget.style.transform = ""; }}
            >
              <Sparkles size={16} />
            </div>
            <span style={{ fontWeight: 800, fontSize: 14, color: "var(--text)", letterSpacing: "-0.01em" }}>
              Smart<span style={{ color: "var(--brand)" }}>Commerce</span>
            </span>
          </Link>

          {/* Desktop nav */}
          <nav style={{ display: "flex", alignItems: "center", gap: 1, flex: 1 }} className="desktop-nav">
            {NAV.map((n) => {
              const active = path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} style={{
                  display: "flex", alignItems: "center", gap: 6,
                  padding: "6px 12px", borderRadius: 8,
                  textDecoration: "none", fontWeight: 600, fontSize: 13,
                  color: active ? "var(--brand)" : "var(--text-2)",
                  background: active ? "rgba(0,212,170,.1)" : "transparent",
                  border: `1px solid ${active ? "rgba(0,212,170,.2)" : "transparent"}`,
                  transition: "all 0.15s", position: "relative",
                }}
                  onMouseEnter={(e) => { if (!active) { e.currentTarget.style.color = "var(--text)"; e.currentTarget.style.background = "rgba(255,255,255,.05)"; } }}
                  onMouseLeave={(e) => { if (!active) { e.currentTarget.style.color = "var(--text-2)"; e.currentTarget.style.background = "transparent"; } }}
                >
                  <n.icon size={14} />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span style={{
                      background: "var(--danger)", color: "#fff",
                      minWidth: 17, height: 17, borderRadius: 999,
                      display: "grid", placeItems: "center",
                      fontSize: 10, fontWeight: 800, padding: "0 4px",
                      animation: "badgePop 0.4s cubic-bezier(0.34,1.56,0.64,1)",
                    }}>
                      {gapCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* Right */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto", flexShrink: 0 }}>

            {/* Search */}
            <button onClick={() => setSearchOpen(true)} style={{
              display: "flex", alignItems: "center", gap: 7,
              padding: "6px 12px", borderRadius: 8,
              border: "1px solid var(--border)", background: "var(--bg-3)",
              color: "var(--text-2)", cursor: "pointer", fontSize: 12.5, fontWeight: 600,
              transition: "all 0.15s",
            }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = "rgba(0,212,170,.3)"; e.currentTarget.style.color = "var(--brand)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--text-2)"; }}
            >
              <Search size={13} />
              <span className="search-hint">Search</span>
              <kbd><Command size={8} />K</kbd>
            </button>

            {/* Theme toggle */}
            <button onClick={toggle} aria-label="Toggle theme" style={{
              width: 34, height: 34, borderRadius: 8,
              border: "1px solid var(--border)", background: "var(--bg-3)",
              display: "grid", placeItems: "center",
              cursor: "pointer", color: "var(--text-2)", transition: "all 0.15s",
            }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = "rgba(0,212,170,.3)"; e.currentTarget.style.color = "var(--brand)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--text-2)"; }}
            >
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            {/* User menu */}
            {user && (
              <div ref={userMenuRef} style={{ position: "relative" }}>
                <button onClick={() => setUserMenuOpen((v) => !v)} style={{
                  display: "flex", alignItems: "center", gap: 7,
                  padding: "4px 8px 4px 4px", borderRadius: 9,
                  border: `1px solid ${userMenuOpen ? "rgba(0,212,170,.3)" : "var(--border)"}`,
                  background: userMenuOpen ? "rgba(0,212,170,.08)" : "var(--bg-3)",
                  cursor: "pointer", transition: "all 0.15s",
                }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: 7,
                    background: "linear-gradient(135deg,#00d4aa,#0ea5e9)",
                    color: "#fff", display: "grid", placeItems: "center",
                    fontWeight: 800, fontSize: 11,
                  }}>
                    {(user.name || "U")[0].toUpperCase()}
                  </div>
                  <div style={{ textAlign: "left" }}>
                    <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text)", lineHeight: 1.2 }}>{user.name}</div>
                    {user.store_name && <div style={{ fontSize: 10.5, color: "var(--text-2)" }}>{user.store_name}</div>}
                  </div>
                  <ChevronDown size={12} style={{ color: "var(--text-2)", transition: "transform 0.2s", transform: userMenuOpen ? "rotate(180deg)" : "" }} />
                </button>

                {userMenuOpen && (
                  <div className="scale-in" style={{
                    position: "absolute", top: "calc(100% + 6px)", right: 0,
                    background: "var(--bg-2)", border: "1px solid var(--border)",
                    borderRadius: 12, boxShadow: "0 16px 48px rgba(0,0,0,.4)",
                    minWidth: 190, overflow: "hidden", zIndex: 50,
                  }}>
                    <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{user.name}</div>
                      {user.store_name && <div style={{ fontSize: 11.5, color: "var(--text-2)", marginTop: 2 }}>{user.store_name}</div>}
                    </div>
                    <button onClick={logout} style={{
                      width: "100%", display: "flex", alignItems: "center", gap: 8,
                      padding: "11px 14px", background: "none", border: "none",
                      cursor: "pointer", color: "var(--danger)", fontWeight: 700, fontSize: 13,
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

            <button className="btn ghost menu-btn small" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu size={17} />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile drawer */}
      <div className={`backdrop ${mobileOpen ? "show" : ""}`} onClick={() => setMobileOpen(false)} />
      {mobileOpen && (
        <div style={{
          position: "fixed", top: 0, left: 0, width: 260, height: "100vh",
          background: "var(--bg-2)", zIndex: 40,
          padding: "18px 12px", display: "flex", flexDirection: "column",
          animation: "slideRight 0.25s ease",
          boxShadow: "16px 0 48px rgba(0,0,0,.5)",
          borderRight: "1px solid var(--border)",
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, padding: "0 4px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 30, height: 30, borderRadius: 8, background: "linear-gradient(135deg,#00d4aa,#0ea5e9)", display: "grid", placeItems: "center", color: "#fff", boxShadow: "0 0 14px rgba(0,212,170,.4)" }}>
                <Sparkles size={15} />
              </div>
              <span style={{ fontWeight: 800, fontSize: 13.5, color: "var(--text)" }}>Smart<span style={{ color: "var(--brand)" }}>Commerce</span></span>
            </div>
            <button onClick={() => setMobileOpen(false)} style={{ background: "var(--bg-3)", border: "1px solid var(--border)", color: "var(--text-2)", cursor: "pointer", display: "grid", placeItems: "center", width: 30, height: 30, borderRadius: 7 }}>
              <X size={14} />
            </button>
          </div>
          <nav style={{ display: "grid", gap: 3 }}>
            {NAV.map((n) => {
              const active = path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} onClick={() => setMobileOpen(false)} style={{
                  display: "flex", alignItems: "center", gap: 10,
                  padding: "10px 12px", borderRadius: 9,
                  color: active ? "var(--brand)" : "var(--text-2)", textDecoration: "none",
                  fontWeight: 600, fontSize: 13.5,
                  background: active ? "rgba(0,212,170,.1)" : "transparent",
                  border: `1px solid ${active ? "rgba(0,212,170,.2)" : "transparent"}`,
                  transition: "all 0.15s",
                }}>
                  <n.icon size={16} />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span style={{ marginLeft: "auto", background: "var(--danger)", color: "#fff", minWidth: 18, height: 18, borderRadius: 999, display: "grid", placeItems: "center", fontSize: 10, fontWeight: 800, padding: "0 5px" }}>
                      {gapCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div style={{ marginTop: "auto", borderTop: "1px solid var(--border)", paddingTop: 12, display: "grid", gap: 4 }}>
            <button onClick={toggle} style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", background: "var(--bg-3)", border: "1px solid var(--border)", color: "var(--text-2)", cursor: "pointer", padding: "9px 12px", borderRadius: 8, fontFamily: "inherit", fontSize: 13, fontWeight: 600 }}>
              {isDark ? <Sun size={15} /> : <Moon size={15} />}
              {isDark ? "Light mode" : "Dark mode"}
            </button>
            {user && (
              <button onClick={logout} style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", background: "var(--danger-soft)", border: "1px solid rgba(244,63,94,.2)", color: "var(--danger)", cursor: "pointer", padding: "9px 12px", borderRadius: 8, fontFamily: "inherit", fontSize: 13, fontWeight: 600 }}>
                <LogOut size={15} /> Sign out
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main */}
      <main id="konten" style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 24px" }}>
        <div key={path} className="fade-in">{children}</div>
      </main>

      {/* Search modal */}
      {searchOpen && (
        <>
          <div className="backdrop show" onClick={() => setSearchOpen(false)} />
          <div className="scale-in" style={{
            position: "fixed", top: "15%", left: "50%", transform: "translateX(-50%)",
            width: 500, maxWidth: "92vw",
            background: "var(--bg-2)", borderRadius: 14, zIndex: 60,
            boxShadow: "0 24px 64px rgba(0,0,0,.5), 0 0 0 1px rgba(0,212,170,.15)",
            border: "1px solid rgba(0,212,170,.15)", overflow: "hidden",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid var(--border)" }}>
              <Search size={16} style={{ color: "var(--brand)", flexShrink: 0 }} />
              <input ref={searchRef} value={searchQ} onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search pages…"
                style={{ border: "none", background: "transparent", flex: 1, fontSize: 15, outline: "none", color: "var(--text)", fontWeight: 500 }} />
              <button onClick={() => { setSearchOpen(false); setSearchQ(""); }} style={{ background: "var(--bg-3)", border: "1px solid var(--border)", cursor: "pointer", color: "var(--text-2)", display: "grid", placeItems: "center", width: 26, height: 26, borderRadius: 6 }}>
                <X size={13} />
              </button>
            </div>
            <div style={{ padding: "6px 8px 10px" }}>
              {filtered.map((n) => {
                const active = path.startsWith(n.href);
                return (
                  <Link key={n.href} href={n.href} onClick={() => { setSearchOpen(false); setSearchQ(""); }}
                    style={{
                      display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                      borderRadius: 9, textDecoration: "none",
                      color: active ? "var(--brand)" : "var(--text)",
                      fontWeight: 600, fontSize: 13.5, transition: "background 0.12s",
                      background: active ? "rgba(0,212,170,.08)" : "transparent",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(0,212,170,.07)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = active ? "rgba(0,212,170,.08)" : "transparent")}
                  >
                    <n.icon size={15} style={{ color: active ? "var(--brand)" : "var(--text-2)" }} />
                    {n.label}
                    {active && <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--text-2)", fontWeight: 600 }}>Current</span>}
                  </Link>
                );
              })}
              {filtered.length === 0 && <div style={{ padding: "20px", textAlign: "center", color: "var(--text-2)", fontSize: 13 }}>No results</div>}
            </div>
            <div style={{ padding: "8px 18px", borderTop: "1px solid var(--border)", display: "flex", gap: 14 }}>
              <span style={{ fontSize: 11, color: "var(--text-3)", display: "flex", alignItems: "center", gap: 4 }}><kbd>↵</kbd> navigate</span>
              <span style={{ fontSize: 11, color: "var(--text-3)", display: "flex", alignItems: "center", gap: 4 }}><kbd>Esc</kbd> close</span>
            </div>
          </div>
        </>
      )}

      <Toaster position="top-right" richColors />
    </>
  );
}
