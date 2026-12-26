import type { Metadata, Viewport } from "next";
import { Sora, Inter } from "next/font/google";
import Shell from "./shell";
import "../theme.css";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  weight: ["400", "600", "700", "800"],
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "SmartCommerce AI",
  description: "Growth intelligence for online store owners",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#12141a" },
  ],
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${sora.variable} ${inter.variable}`} suppressHydrationWarning>
      <head>
        {/* theme applied before paint to avoid flash */}
        <script dangerouslySetInnerHTML={{ __html: `
          (function() {
            try {
              var t = localStorage.getItem('sc-theme');
              if (!t) t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
              document.documentElement.setAttribute('data-theme', t);
            } catch (e) {}
          })();
        `}} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
