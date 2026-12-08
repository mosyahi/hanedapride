import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "POTrack — HanedaPride",
  description:
    "Aplikasi monitoring kedatangan PO, status Receiving Input (RI), dan pengingat email otomatis untuk purchasing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
