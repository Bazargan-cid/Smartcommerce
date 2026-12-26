"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, Users, Package, ShoppingCart, PieChart,
  Sparkles, Menu, LogOut, Store, PanelLeftClose, PanelLeftOpen,
  Search, Sun, Moon, Command,
} from "lucide-react";
import { Toaster } from "sonner";
import { getToken, clearToken } from "@/lib/auth";

type Theme = "light" | "dark";

function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    const stored = (typeof window !== "undefined" && localStorage.getItem("sc-theme")) as Theme | null;
    const system = window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const initial = stored || system;
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);
  }, []);
  const set = (t: Theme) => {
    setTheme(t);
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("sc-theme", t); } catch { /* private */ }
  };
  return [theme, set];
}

const NAV_GROUPS: { label: string; items: { href: string; label: string; icon: any; badge?: boolean }[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "Growth",
    items: [
      { href: "/insights", label: "AI Analysis", icon: Sparkles, badge: true },
      { href: "/segmentation", label: "Segments", icon: PieChart },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/orders", label: "Orders", icon: ShoppingCart },
      { href: "/products", label: "Products", icon: Package },
      { href: "/customers", label: "Customers", icon: Users },
      { href: "/channels", label: "Channels", icon: Store },
    ],
  },
];

const ALL_LINKS = NAV_GROUPS.flatMap((g) => g.items.map((i) => ({
  ...i, group: g.label,
})));

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);          // mobile drawer
  const [collapsed, setCollapsed] = useState(false); // desktop collapse
  const [gapCount, setGapCount] = useState<number | null>(null);
  const [user, setUser] = useState<{ name: string; role: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const paletteInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    setReady(true);
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/auth/me`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    }).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((b) => setUser(b?.data))
      .catch(() => { /* api() handles 401 redirect */ });
  }, [router]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/insights`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json())
      .then((b) => setGapCount(b?.data?.gaps?.length ?? 0))
      .catch(() => {});
  }, [path]);

  // Cmd/Ctrl+K palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (paletteOpen) {
      setPaletteQuery("");
      setTimeout(() => paletteInputRef.current?.focus(), 50);
    }
  }, [paletteOpen]);

  const logout = () => { clearToken(); router.replace("/login"); };

  const filteredLinks = ALL_LINKS.filter((l) =>
    l.label.toLowerCase().includes(paletteQuery.toLowerCase()));

  if (!ready) {
    return <div style={{ minHeight: "100vh", background: "var(--bg)" }} />;
  }

  const SIDEBAR_W = collapsed ? 60 : 212;

  return (
    <>
      {/* Command palette */}
      {paletteOpen && (
        <>
          <div onClick={() => setPaletteOpen(false)} style={{
            position: "fixed", inset: 0, background: "rgba(10,12,16,0.45)", zIndex: 99,
          }} aria-hidden="true" />
          <div role="dialog" aria-label="Command palette" style={{
            position: "fixed", top: "18%", left: "50%", transform: "translateX(-50%)",
            width: "min(520px, 92vw)", background: "var(--surface)",
            border: "1px solid var(--line)", borderRadius: "var(--r-panel)",
            boxShadow: "var(--shadow-panel)", zIndex: 100, overflow: "hidden",
            animation: "fadeUp var(--t-med) both",
          }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
              <Search size={16} aria-hidden="true" style={{ color: "var(--text-muted)" }} />
              <input ref={paletteInputRef} value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Jump to…"
                aria-label="Search pages"
                style={{
                  flex: 1, border: "none", outline: "none", background: "transparent",
                  color: "var(--text)", fontFamily: "inherit", fontSize: "var(--fs-lg)",
                }} />
              <kbd style={{
                fontSize: 10, color: "var(--text-muted)", border: "1px solid var(--line)",
                borderRadius: 5, padding: "2px 6px",
              }}>ESC</kbd>
            </div>
            <div style={{ maxHeight: 320, overflowY: "auto", padding: 6 }}>
              {filteredLinks.map((l) => (
                <button key={l.href} onClick={() => { setPaletteOpen(false); router.push(l.href); }}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, width: "100%",
                    padding: "9px 12px", borderRadius: "var(--r-ctl)",
                    background: "transparent", border: "none", cursor: "pointer",
                    color: "var(--text)", fontFamily: "inherit", fontSize: "var(--fs-md)",
                    textAlign: "left",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-hover)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                  <l.icon size={15} aria-hidden="true" style={{ color: "var(--text-muted)" }} />
                  <span style={{ fontWeight: 600 }}>{l.label}</span>
                  <span className="muted" style={{ fontSize: "var(--fs-xs)", marginLeft: "auto" }}>{l.group}</span>
                </button>
              ))}
              {filteredLinks.length === 0 && (
                <div className="muted" style={{ padding: "14px 12px", fontSize: "var(--fs-sm)" }}>
                  No matches for “{paletteQuery}”
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <style>{`
        @media (max-width: 900px) {
          .desktop-sidebar { display: none !important; }
          .menu-btn { display: inline-flex !important; }
          .collapse-btn { display: none !important; }
        }
        @media (max-width: 640px) {
          #konten { padding: var(--s4) var(--s3) !important; }
        }
      `}</style>
      <a href="#konten" style={{
        position: "absolute", left: -9999, top: 0, zIndex: 100,
        background: "var(--surface)", color: "var(--text)",
        padding: "10px 16px", borderRadius: "var(--r-ctl)", fontWeight: 700,
      }}>Skip to content</a>

      <div style={{ display: "flex", minHeight: "100vh" }}>
        {/* Sidebar */}
        <aside className="desktop-sidebar" style={{
          width: SIDEBAR_W, flexShrink: 0, position: "sticky", top: 0, height: "100vh",
          background: "var(--bg-subtle)", borderRight: "1px solid var(--line)",
          display: "flex", flexDirection: "column",
          transition: "width var(--t-med)",
          overflow: "hidden",
          zIndex: 40,
        }} >
          <div style={{
            display: "flex", alignItems: "center", gap: 10,
            padding: collapsed ? "16px 12px" : "16px 14px", minHeight: 64,
          }}>
            <div style={{
              width: 32, height: 32, borderRadius: "var(--r-ctl)", flexShrink: 0,
              background: "var(--primary)", color: "var(--on-primary)",
              display: "grid", placeItems: "center",
            }}>
              <Sparkles size={16} aria-hidden="true" />
            </div>
            {!collapsed && (
              <div style={{ overflow: "hidden", whiteSpace: "nowrap" }}>
                <div style={{ fontWeight: 700, fontSize: "var(--fs-md)", fontFamily: "var(--font-display)" }}>
                  SmartCommerce
                </div>
              </div>
            )}
          </div>

          <nav aria-label="Main navigation" style={{ flex: 1, padding: "4px 8px", overflowY: "auto" }}>
            {NAV_GROUPS.map((group) => (
              <div key={group.label} style={{ marginBottom: "var(--s4)" }}>
                {!collapsed && (
                  <div style={{
                    fontSize: 10, fontWeight: 700, color: "var(--text-muted)",
                    textTransform: "uppercase", letterSpacing: "0.08em",
                    padding: "0 12px 4px",
                  }}>{group.label}</div>
                )}
                {group.items.map((n) => {
                  const active = n.href === "/dashboard"
                    ? path === "/dashboard" : path.startsWith(n.href);
                  return (
                    <Link key={n.href} href={n.href} title={collapsed ? n.label : undefined}
                      onClick={() => setOpen(false)}
                      style={{
                        display: "flex", alignItems: "center", gap: 11,
                        padding: "8px 12px", margin: "1px 0",
                        borderRadius: "var(--r-ctl)", textDecoration: "none",
                        color: active ? "var(--primary)" : "var(--text-secondary)",
                        fontWeight: active ? 650 : 550,
                        fontSize: "var(--fs-sm)",
                        background: active ? "var(--primary-soft)" : "transparent",
                        transition: "background var(--t-fast), color var(--t-fast)",
                        whiteSpace: "nowrap",
                      }}
                      onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = "var(--surface-hover)"; }}
                      onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}>
                      <n.icon size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
                      {!collapsed && <span>{n.label}</span>}
                      {!collapsed && n.badge && gapCount ? (
                        <span className="num" aria-label={`${gapCount} gaps detected`} style={{
                          marginLeft: "auto", background: "var(--danger)",
                          color: "#fff", minWidth: 19, height: 19, borderRadius: 99,
                          display: "grid", placeItems: "center",
                          fontSize: "var(--fs-xs)", fontWeight: 700,
                        }}>{gapCount}</span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          {user && (
            <div style={{
              margin: "0 8px 8px", padding: "8px 10px",
              borderTop: "1px solid var(--line)", paddingTop: "var(--s3)",
              display: "flex", alignItems: "center", gap: 10,
            }}>
              <div style={{
                width: 30, height: 30, borderRadius: 99, flexShrink: 0,
                background: "var(--primary-soft)", color: "var(--primary)",
                display: "grid", placeItems: "center", fontWeight: 700, fontSize: 12,
              }}>{(user.name || "U")[0].toUpperCase()}</div>
              {!collapsed && (
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{
                    fontWeight: 650, fontSize: "var(--fs-sm)",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>{user.name}</div>
                  <div style={{ color: "var(--text-muted)", fontSize: 10.5 }}>{user.role}</div>
                </div>
              )}
              <button onClick={logout} aria-label="Sign out" title="Sign out"
                style={{
                  background: "transparent", border: "none", color: "var(--text-muted)",
                  cursor: "pointer", borderRadius: "var(--r-ctl)", padding: 6,
                  display: "inline-flex", flexShrink: 0,
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-hover)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                <LogOut size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </aside>

        {/* Main column */}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          {/* Top bar */}
          <header style={{
            position: "sticky", top: 0, zIndex: 30,
            display: "flex", alignItems: "center", gap: "var(--s3)",
            padding: "0 var(--s5)", height: 56,
            background: "var(--surface)", borderBottom: "1px solid var(--line)",
          }}>
            <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Open menu"
              style={{
                background: "none", border: "none", color: "var(--text-secondary)",
                cursor: "pointer", padding: 6, borderRadius: "var(--r-ctl)",
                display: "none", alignItems: "center",
              }}>
              <Menu size={18} aria-hidden="true" />
            </button>

            <button onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="collapse-btn"
              style={{
                background: "none", border: "none", color: "var(--text-muted)",
                cursor: "pointer", padding: 6, borderRadius: "var(--r-ctl)",
                display: "inline-flex", alignItems: "center",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-subtle)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
              {collapsed ? <PanelLeftOpen size={16} aria-hidden="true" /> : <PanelLeftClose size={16} aria-hidden="true" />}
            </button>

            <button onClick={() => setPaletteOpen(true)}
              aria-label="Search (Ctrl+K)"
              style={{
                flex: 1, maxWidth: 320, display: "flex", alignItems: "center", gap: 8,
                padding: "7px 12px", borderRadius: "var(--r-ctl)",
                background: "var(--bg-subtle)", border: "1px solid var(--line)",
                color: "var(--text-muted)", fontFamily: "inherit",
                fontSize: "var(--fs-sm)", cursor: "pointer",
              }}>
              <Search size={14} aria-hidden="true" />
              <span>Search</span>
              <kbd style={{
                marginLeft: "auto", display: "inline-flex", gap: 3, alignItems: "center",
                fontSize: 10, border: "1px solid var(--line)", borderRadius: 5,
                padding: "1px 6px", fontFamily: "inherit",
              }}>
                <Command size={9} aria-hidden="true" />K
              </kbd>
            </button>

            <div style={{ flex: 1 }} />

            <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title="Toggle theme"
              style={{
                background: "none", border: "1px solid var(--line)",
                color: "var(--text-secondary)", cursor: "pointer",
                borderRadius: "var(--r-ctl)", padding: 7,
                display: "inline-flex", alignItems: "center",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-subtle)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
              {theme === "dark" ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            </button>
          </header>

          <main id="konten" style={{
            flex: 1, padding: "var(--s6) var(--s6)", maxWidth: 1160, width: "100%",
            margin: "0 auto",
          }}>
            <div key={path} className="fade-in">{children}</div>
          </main>
        </div>
      </div>

      {/* Mobile drawer */}
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{
            position: "fixed", inset: 0, background: "rgba(10,12,16,0.45)", zIndex: 59,
          }} aria-hidden="true" />
          <aside style={{
            position: "fixed", left: 0, top: 0, bottom: 0, width: 240,
            background: "var(--bg-subtle)", borderRight: "1px solid var(--line)",
            zIndex: 60, display: "flex", flexDirection: "column",
            animation: "sheetIn var(--t-med) both",
          }}>
            <style>{`@keyframes sheetIn { from { transform: translateX(-30px); opacity: 0; } to { transform: none; opacity: 1; } }`}</style>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 14px" }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <div style={{
                  width: 32, height: 32, borderRadius: "var(--r-ctl)",
                  background: "var(--primary)", color: "var(--on-primary)",
                  display: "grid", placeItems: "center",
                }}>
                  <Sparkles size={16} aria-hidden="true" />
                </div>
                <b style={{ fontFamily: "var(--font-display)" }}>SmartCommerce</b>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close menu"
                style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: 6 }}>
                <LogOut size={16} aria-hidden="true" style={{ transform: "rotate(90deg)" }} />
              </button>
            </div>
            <nav aria-label="Mobile navigation" onClick={() => setOpen(false)} style={{ padding: "0 8px", overflowY: "auto" }}>
              {NAV_GROUPS.map((group) => (
                <div key={group.label} style={{ marginBottom: "var(--s4)" }}>
                  <div style={{
                    fontSize: 10, fontWeight: 700, color: "var(--text-muted)",
                    textTransform: "uppercase", letterSpacing: "0.08em", padding: "0 12px 4px",
                  }}>{group.label}</div>
                  {group.items.map((n) => {
                    const active = n.href === "/dashboard" ? path === "/dashboard" : path.startsWith(n.href);
                    return (
                      <Link key={n.href} href={n.href} style={{
                        display: "flex", alignItems: "center", gap: 11,
                        padding: "9px 12px", margin: "1px 0", borderRadius: "var(--r-ctl)",
                        textDecoration: "none", fontSize: "var(--fs-sm)",
                        color: active ? "var(--primary)" : "var(--text-secondary)",
                        fontWeight: active ? 650 : 550,
                        background: active ? "var(--primary-soft)" : "transparent",
                      }}>
                        <n.icon size={16} aria-hidden="true" />
                        {n.label}
                        {n.badge && gapCount ? (
                          <span className="num" style={{
                            marginLeft: "auto", background: "var(--danger)", color: "#fff",
                            minWidth: 19, height: 19, borderRadius: 99,
                            display: "grid", placeItems: "center", fontSize: "var(--fs-xs)",
                            fontWeight: 700,
                          }}>{gapCount}</span>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </aside>
        </>
      )}

      <Toaster position="top-right" richColors theme={theme as any} aria-live="polite" />
    </>
  );
}
