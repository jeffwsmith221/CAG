import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cagliari Content Engine",
  description: "AI-powered content engine for Cagliari Calcio",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a
          href="/"
          style={{
            position: "fixed",
            top: 14,
            left: 14,
            zIndex: 9999,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "9px 16px 9px 12px",
            borderRadius: 999,
            background: "rgba(12,15,20,.82)",
            color: "#fff",
            border: "1px solid rgba(255,255,255,.12)",
            backdropFilter: "blur(10px)",
            fontSize: 12,
            letterSpacing: ".06em",
            textTransform: "uppercase",
            fontWeight: 600,
            textDecoration: "none",
            boxShadow: "0 4px 14px rgba(0,0,0,.25)",
          }}
        >
          <span style={{ fontSize: 14, lineHeight: 1 }}>←</span>
          <span>Dashboard</span>
        </a>
        {children}
      </body>
    </html>
  );
}
