import { Plus_Jakarta_Sans } from "next/font/google";
import "../(app)/globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
});

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body>
        <div style={{
          minHeight: "100vh", display: "grid", placeItems: "center",
          background: "linear-gradient(135deg,#1e1b4b,#4338ca 60%,#6d28d9)",
          padding: 24,
        }}>
          {children}
        </div>
      </body>
    </html>
  );
}
