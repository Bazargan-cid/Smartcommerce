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
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); setSearchOpen((v) => !v); }
      if (e.key === "Escape") { setSearchOpen(false); setUserMenuOpen(false); setMobileOpen(false); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => { if (searchOpen) setTimeout(() => searchRef.current?.focus(), 50); }, [searchOpen]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = NAV.filter((l) => l.label.toLowerCase().includes(searchQ.toLowerCase()));
  const logout = () => { clearToken(); router.replace("/login"); };

  if (!ready) return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "grid", placeItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
        <div style={{
          width: 52, height: 52, borderRadius: 16,
          background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
          display: "grid", placeItems: "center", color: "#fff",
          boxShadow: "0 8px 24px -8px rgba(99,102,241,.6)",
          animation: "float 2s ease-in-out infinite",
        }}>
          <Sparkles size={24} />
        </div>
        <div style={{ color: "var(--muted)", fontSize: 13, fontWeight: 600 }}>Loading SmartCommerce…</div>
        <div style={{ display: "flex", gap: 6 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{
              width: 6, height: 6, borderRadius: "50%",
              background: "var(--grad-1)", opacity: 0.4,
              animation: `pulseSoft 1.2s ease-in-out ${i * 0.2}s infinite`,
            }} />
          ))}
        </div>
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
        background: scrolled
          ? theme === "dark"
            ? "rgba(8,12,20,.85)"
            : "rgba(248,250,252,.85)"
          : "var(--card)",
        backdropFilter: scrolled ? "blur(20px) saturate(180%)" : "none",
        borderBottom: `1px solid ${scrolled ? "rgba(99,102,241,.12)" : "var(--border)"}`,
        boxShadow: scrolled ? "0 4px 24px -8px rgba(99,102,241,.15)" : "none",
        transition: "all 0.3s ease",
      }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "0 24px", height: 60, display: "flex", alignItems: "center", gap: 16 }}>

          {/* Logo */}
          <Link href="/dashboard" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", flexShrink: 0 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 10,
              background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
              display: "grid", placeItems: "center", color: "#fff",
              boxShadow: "0 4px 12px -4px rgba(99,102,241,.6)",
              transition: "transform 0.3s cubic-bezier(0.34,1.56,0.64,1), box-shadow 0.3s",
            }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = "rotate(-8deg) scale(1.1)"; e.currentTarget.style.boxShadow = "0 8px 20px -4px rgba(99,102,241,.7)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = ""; e.currentTarget.style.boxShadow = "0 4px 12px -4px rgba(99,102,241,.6)"; }}
            >
              <Sparkles size={17} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 14, color: "var(--text)", letterSpacing: "-0.02em", lineHeight: 1.1 }}>SmartCommerce</div>
              <div style={{ fontSize: 10, color: "var(--faint)", fontWeight: 600, letterSpacing: ".04em" }}>AI POWERED</div>
            </div>
          </Link>

          {/* Desktop nav */}
          <nav style={{ display: "flex", alignItems: "center", gap: 2, flex: 1 }} className="desktop-nav">
            {NAV.map((n) => {
              const active = path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} style={{
                  display: "flex", alignItems: "center", gap: 6,
                  padding: "7px 13px", borderRadius: 10,
                  textDecoration: "none", fontWeight: 600, fontSize: 13.5,
                  color: active ? "#6366f1" : "var(--muted)",
                  background: active ? "rgba(99,102,241,.1)" : "transparent",
                  transition: "all 0.2s", position: "relative",
                  boxShadow: active ? "inset 0 0 0 1px rgba(99,102,241,.2)" : "none",
                }}
                  onMouseEnter={(e) => { if (!active) { e.currentTarget.style.background = "rgba(99,102,241,.07)"; e.currentTarget.style.color = "var(--text)"; } }}
                  onMouseLeave={(e) => { if (!active) { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "var(--muted)"; } }}
                >
                  <n.icon size={15} />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span style={{
                      background: "linear-gradient(135deg,#c03d26,#e05a3a)",
                      color: "#fff", minWidth: 18, height: 18, borderRadius: 999,
                      display: "grid", placeItems: "center", fontSize: 10.5, fontWeight: 800, padding: "0 5px",
                      animation: "badgePop 0.4s cubic-bezier(0.34,1.56,0.64,1)",
                      boxShadow: "0 2px 8px -2px rgba(192,61,38,.5)",
                    }}>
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
              padding: "7px 13px", borderRadius: 10,
              border: "1.5px solid var(--border)", background: "var(--bg)",
              color: "var(--faint)", cursor: "pointer", fontSize: 13,
              transition: "all 0.2s",
            }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#6366f1"; e.currentTarget.style.color = "#6366f1"; e.currentTarget.style.boxShadow = "0 0 0 3px rgba(99,102,241,.1)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--faint)"; e.currentTarget.style.boxShadow = "none"; }}
            >
              <Search size={14} />
              <span className="search-hint" style={{ fontWeight: 600 }}>Search…</span>
              <kbd style={{ marginLeft: 2 }}><Command size={9} />K</kbd>
            </button>

            {/* Dark mode toggle */}
            <button onClick={toggle} aria-label="Toggle dark mode" style={{
              width: 38, height: 38, borderRadius: 10, border: "1.5px solid var(--border)",
              background: "var(--bg)", display: "grid", placeItems: "center",
              cursor: "pointer", color: "var(--muted)", transition: "all 0.2s",
            }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#6366f1"; e.currentTarget.style.color = "#6366f1"; e.currentTarget.style.background = "rgba(99,102,241,.07)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--muted)"; e.currentTarget.style.background = "var(--bg)"; }}
            >
              <div style={{ transition: "transform 0.4s cubic-bezier(0.34,1.56,0.64,1)", transform: theme === "dark" ? "rotate(0deg)" : "rotate(180deg)" }}>
                {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              </div>
            </button>

            {/* User menu */}
            {user && (
              <div ref={userMenuRef} style={{ position: "relative" }}>
                <button onClick={() => setUserMenuOpen((v) => !v)} style={{
                  display: "flex", alignItems: "center", gap: 8,
                  padding: "5px 10px 5px 5px", borderRadius: 11,
                  border: `1.5px solid ${userMenuOpen ? "#6366f1" : "var(--border)"}`,
                  background: userMenuOpen ? "rgba(99,102,241,.07)" : "var(--bg)",
                  cursor: "pointer", transition: "all 0.2s",
                }}
                  onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#6366f1"; e.currentTarget.style.background = "rgba(99,102,241,.07)"; }}
                  onMouseLeave={(e) => { if (!userMenuOpen) { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.background = "var(--bg)"; } }}
                >
                  <div style={{
                    width: 28, height: 28, borderRadius: 8,
                    background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
                    color: "#fff", display: "grid", placeItems: "center",
                    fontWeight: 800, fontSize: 12,
                    boxShadow: "0 2px 8px -2px rgba(99,102,241,.5)",
                  }}>
                    {(user.name || "U")[0].toUpperCase()}
                  </div>
                  <div style={{ textAlign: "left" }}>
                    <div style={{ fontWeight: 700, fontSize: 12.5, color: "var(--text)", lineHeight: 1.2 }}>{user.name}</div>
                    {user.store_name && <div style={{ fontSize: 11, color: "var(--faint)" }}>{user.store_name}</div>}
                  </div>
                  <ChevronDown size={13} style={{ color: "var(--faint)", transition: "transform 0.25s", transform: userMenuOpen ? "rotate(180deg)" : "" }} />
                </button>

                {userMenuOpen && (
                  <div className="scale-in" style={{
                    position: "absolute", top: "calc(100% + 8px)", right: 0,
                    background: "var(--card)", border: "1px solid var(--border)",
                    borderRadius: 14, boxShadow: "0 16px 40px rgba(0,0,0,.15)",
                    minWidth: 200, overflow: "hidden", zIndex: 50,
                  }}>
                    <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", background: "rgba(99,102,241,.04)" }}>
                      <div style={{ fontWeight: 800, fontSize: 13.5 }}>{user.name}</div>
                      {user.store_name && <div style={{ fontSize: 12, color: "var(--faint)", marginTop: 2 }}>{user.store_name}</div>}
                    </div>
                    <button onClick={logout} style={{
                      width: "100%", display: "flex", alignItems: "center", gap: 9,
                      padding: "12px 16px", background: "none", border: "none",
                      cursor: "pointer", color: "var(--danger)", fontWeight: 700, fontSize: 13.5,
                      fontFamily: "inherit", transition: "background 0.15s",
                    }}
                      onMouseEnter={(e) => e.currentTarget.style.background = "var(--danger-soft)"}
                      onMouseLeave={(e) => e.currentTarget.style.background = "none"}
                    >
                      <LogOut size={15} /> Sign out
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
          position: "fixed", top: 0, left: 0, width: 270, height: "100vh",
          background: theme === "dark"
            ? "linear-gradient(180deg,#0a0e1a,#0f172a)"
            : "linear-gradient(180deg,#1e1b4b,#312e81)",
          zIndex: 40, padding: "20px 14px", display: "flex", flexDirection: "column",
          animation: "slideRight 0.28s cubic-bezier(0.2,0.8,0.2,1)",
          boxShadow: "24px 0 64px rgba(0,0,0,.4)",
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, padding: "0 6px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", display: "grid", placeItems: "center", color: "#fff", boxShadow: "0 4px 12px -4px rgba(99,102,241,.6)" }}>
                <Sparkles size={17} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14, color: "#fff" }}>SmartCommerce</div>
                <div style={{ fontSize: 10, color: "#a5b4fc", fontWeight: 600, letterSpacing: ".04em" }}>AI POWERED</div>
              </div>
            </div>
            <button onClick={() => setMobileOpen(false)} style={{ background: "rgba(255,255,255,.1)", border: "none", color: "#a5b4fc", cursor: "pointer", display: "grid", placeItems: "center", width: 32, height: 32, borderRadius: 8 }}>
              <X size={16} />
            </button>
          </div>
          <nav style={{ display: "grid", gap: 4 }}>
            {NAV.map((n) => {
              const active = path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} onClick={() => setMobileOpen(false)} style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "11px 14px", borderRadius: 12,
                  color: active ? "#fff" : "#c7d2fe", textDecoration: "none",
                  fontWeight: 600, fontSize: 14,
                  background: active ? "linear-gradient(90deg,rgba(99,102,241,.8),rgba(139,92,246,.8))" : "transparent",
                  transition: "all 0.2s",
                  boxShadow: active ? "0 4px 14px -4px rgba(99,102,241,.4)" : "none",
                }}>
                  <n.icon size={17} />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span style={{ marginLeft: "auto", background: "#c03d26", color: "#fff", minWidth: 20, height: 20, borderRadius: 999, display: "grid", placeItems: "center", fontSize: 11, fontWeight: 800, padding: "0 6px" }}>
                      {gapCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div style={{ marginTop: "auto", borderTop: "1px solid rgba(255,255,255,.08)", paddingTop: 14, display: "grid", gap: 4 }}>
            <button onClick={toggle} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", background: "rgba(255,255,255,.06)", border: "none", color: "#a5b4fc", cursor: "pointer", padding: "10px 14px", borderRadius: 10, fontFamily: "inherit", fontSize: 13.5, fontWeight: 600 }}>
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
            {user && (
              <button onClick={logout} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", background: "rgba(220,38,38,.1)", border: "none", color: "#fca5a5", cursor: "pointer", padding: "10px 14px", borderRadius: 10, fontFamily: "inherit", fontSize: 13.5, fontWeight: 600 }}>
                <LogOut size={16} /> Sign out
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
            position: "fixed", top: "16%", left: "50%", transform: "translateX(-50%)",
            width: 520, maxWidth: "92vw",
            background: "var(--card)", borderRadius: 20, zIndex: 60,
            boxShadow: "0 32px 80px rgba(0,0,0,.25), 0 0 0 1px rgba(99,102,241,.15)",
            border: "1px solid var(--border)", overflow: "hidden",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 20px", borderBottom: "1px solid var(--border)" }}>
              <Search size={17} style={{ color: "var(--grad-1)", flexShrink: 0 }} />
              <input ref={searchRef} value={searchQ} onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search pages…"
                style={{ border: "none", background: "transparent", flex: 1, fontSize: 16, outline: "none", color: "var(--text)", fontWeight: 500 }} />
              <button onClick={() => { setSearchOpen(false); setSearchQ(""); }} style={{ background: "var(--border)", border: "none", cursor: "pointer", color: "var(--muted)", display: "grid", placeItems: "center", width: 28, height: 28, borderRadius: 7 }}>
                <X size={14} />
              </button>
            </div>
            <div style={{ padding: "8px 10px 12px" }}>
              {filtered.map((n) => {
                const active = path.startsWith(n.href);
                return (
                  <Link key={n.href} href={n.href} onClick={() => { setSearchOpen(false); setSearchQ(""); }}
                    style={{
                      display: "flex", alignItems: "center", gap: 12, padding: "11px 14px",
                      borderRadius: 12, textDecoration: "none",
                      color: active ? "#6366f1" : "var(--text)",
                      fontWeight: 600, fontSize: 14, transition: "background 0.15s",
                      background: active ? "rgba(99,102,241,.08)" : "transparent",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(99,102,241,.08)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = active ? "rgba(99,102,241,.08)" : "transparent")}
                  >
                    <n.icon size={16} style={{ color: active ? "#6366f1" : "var(--faint)" }} />
                    {n.label}
                    {active && <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--faint)", fontWeight: 600 }}>Current page</span>}
                  </Link>
                );
              })}
              {filtered.length === 0 && <div style={{ padding: "24px", textAlign: "center", color: "var(--faint)", fontSize: 13 }}>No pages found</div>}
            </div>
            <div style={{ padding: "10px 20px", borderTop: "1px solid var(--border)", display: "flex", gap: 16, background: "rgba(99,102,241,.03)" }}>
              <span style={{ fontSize: 11.5, color: "var(--faint)", display: "flex", alignItems: "center", gap: 5 }}><kbd>↵</kbd> to navigate</span>
              <span style={{ fontSize: 11.5, color: "var(--faint)", display: "flex", alignItems: "center", gap: 5 }}><kbd>Esc</kbd> to close</span>
            </div>
          </div>
        </>
      )}

      <Toaster position="top-right" richColors />
    </>
  );
}
