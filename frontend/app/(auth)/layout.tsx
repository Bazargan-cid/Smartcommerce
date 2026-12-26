import { Sora } from "next/font/google";
import "../theme.css";

const jakarta = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
});

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body>
        <div style={{
          minHeight: "100vh", display: "grid", placeItems: "center",
          background: "linear-gradient(135deg,#0f0e2a 0%,#1e1b4b 40%,#312e81 70%,#4c1d95 100%)",
          padding: 24, position: "relative", overflow: "hidden",
        }}>
          {/* Decorative orbs */}
          <div style={{
            position: "absolute", width: 400, height: 400, borderRadius: "50%",
            background: "radial-gradient(circle,rgba(99,102,241,.25) 0%,transparent 70%)",
            top: "-100px", left: "-100px", pointerEvents: "none",
          }} />
          <div style={{
            position: "absolute", width: 300, height: 300, borderRadius: "50%",
            background: "radial-gradient(circle,rgba(168,85,247,.2) 0%,transparent 70%)",
            bottom: "-60px", right: "-60px", pointerEvents: "none",
          }} />
          <div style={{
            position: "absolute", width: 200, height: 200, borderRadius: "50%",
            background: "radial-gradient(circle,rgba(192,61,38,.15) 0%,transparent 70%)",
            top: "40%", right: "20%", pointerEvents: "none",
          }} />
          <div style={{ position: "relative", zIndex: 1, width: "100%" }}>
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
