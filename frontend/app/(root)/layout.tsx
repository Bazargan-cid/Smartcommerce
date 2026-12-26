import { Sora } from "next/font/google";
import "../theme.css";

const jakarta = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
});

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body>{children}</body>
    </html>
  );
}
