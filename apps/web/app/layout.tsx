import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { authMode } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "OCCUR", template: "%s · OCCUR" },
  description: "OCCUR Security Operations System",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#32105C" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const body = (
    <html lang="en-GB">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
  if (authMode === "clerk") {
    const { ClerkProvider } = await import("@clerk/nextjs");
    return <ClerkProvider>{body}</ClerkProvider>;
  }
  return body;
}
