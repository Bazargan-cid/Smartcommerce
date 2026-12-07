import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "SmartCommerce AI",
  description: "Online market solution — data, gap, tindakan",
};

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/orders", label: "Order" },
  { href: "/customers", label: "Pelanggan" },
  { href: "/products", label: "Produk" },
  { href: "/segmentation", label: "Segmentasi" },
  { href: "/insights", label: "Analisis AI" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>
        <div className="layout">
          <aside className="sidebar">
            <h1>
              Smart<span>Commerce</span> AI
            </h1>
            <nav>
              {NAV.map((n) => (
                <Link key={n.href} href={n.href}>
                  {n.label}
                </Link>
              ))}
            </nav>
          </aside>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
