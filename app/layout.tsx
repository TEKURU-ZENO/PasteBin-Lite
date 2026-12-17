import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pastebin Lite",
  description: "Create and share text pastes with optional expiry and view limits.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
