import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Real-time dashboard",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="bg-bg scheme-dark">
      <body className="font-sans text-fg tabular-nums">{children}</body>
    </html>
  );
}
