import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Shell from "./shell";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "SmartCommerce AI",
  description: "Online market solution — data, gap, tindakan",
};

export const viewport: Viewport = {
  themeColor: "#312e81",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
