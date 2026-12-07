"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, Users, Package, ShoppingCart, PieChart,
  Sparkles, Menu,
} from "lucide-react";
import { Toaster } from "sonner";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/customers", label: "Pelanggan", icon: Users },
  { href: "/products", label: "Produk", icon: Package },
  { href: "/orders", label: "Order", icon: ShoppingCart },
  { href: "/segmentation", label: "Segmentasi", icon: PieChart },
  { href: "/insights", label: "Analisis AI", icon: Sparkles, badge: true },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [gapCount, setGapCount] = useState<number | null>(null);

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/insights`)
      .then((r) => r.json())
      .then((b) => setGapCount(b?.data?.gaps?.length ?? 0))
      .catch(() => {});  // gap count opsional — diam di shell agar tidak spam toast
  }, [path]);

  return (
    <>
      <a
        href="#konten"
        style={{ position: "absolute", left: -9999, top: 0, zIndex: 100,
                 background: "#fff", padding: "10px 16px", borderRadius: 8, fontWeight: 700 }}
      >
        Langsung ke konten
      </a>
      <div className="shell">
        <aside className={`sidebar ${open ? "open" : ""}`}>
          <div className="logo">
            <div className="mark"><Sparkles size={19} aria-hidden="true" /></div>
            <div><b>SmartCommerce AI</b><span>online market solution</span></div>
          </div>
          <nav className="nav" aria-label="Navigasi utama" onClick={() => setOpen(false)}>
            {NAV.map((n) => {
              const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} className={active ? "active" : ""}>
                  <n.icon size={17} aria-hidden="true" />
                  {n.label}
                  {n.badge && gapCount ? (
                    <span className="badge-count num" aria-label={`${gapCount} gap terdeteksi`}>
                      {gapCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </aside>
        <div className={`backdrop ${open ? "show" : ""}`} onClick={() => setOpen(false)} />
        <main className="content" id="konten">
          <button
            className="btn ghost menu-btn"
            onClick={() => setOpen(true)}
            aria-label="Buka menu navigasi"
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
