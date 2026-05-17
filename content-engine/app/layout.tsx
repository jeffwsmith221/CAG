import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cagliari Content Engine",
  description: "AI-powered content engine for Cagliari Calcio",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
