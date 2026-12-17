import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { getLocale } from "@/i18n/server";
import { I18nProvider } from "@/i18n/client";
import { SITE_URL } from "@/lib/site";

// Self-hosted by Next.js; latin-ext covers Azerbaijani (ə, ğ, ş, ı), cyrillic covers Russian.
const inter = Inter({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "AgroPilot | Aqrar biznesin idarə edilməsi",
  description: "Aqrar biznesin ehtiyatlarını, anbarlarını, əməliyyatlarını, maliyyəsini və hesabatlarını vahid iş məkanında idarə edin.",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5f8f5",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${inter.variable} bg-background`} data-scroll-behavior="smooth">
      <body className="bg-background font-sans text-foreground antialiased">
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
