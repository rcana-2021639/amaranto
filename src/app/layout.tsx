import type { Metadata, Viewport } from "next";
import { AppProviders } from "@/components/providers/app-providers";
import { fontVariables } from "@/lib/fonts";
import { site } from "@/config/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: `${site.name} · ${site.tagline}`,
    template: `%s · ${site.name}`,
  },
  description: site.description,
  applicationName: site.name,
  keywords: [
    "historial médico",
    "expediente clínico",
    "emergencias médicas",
    "alergias",
    "interacciones medicamentosas",
    "QR médico",
    "triage",
  ],
  authors: [{ name: site.name }],
  openGraph: {
    type: "website",
    locale: "es_GT",
    url: site.url,
    siteName: site.name,
    title: `${site.name} · ${site.tagline}`,
    description: site.promise,
  },
  twitter: {
    card: "summary_large_image",
    title: `${site.name} · ${site.tagline}`,
    description: site.promise,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#12091d" },
    { media: "(prefers-color-scheme: light)", color: "#f8f5fd" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${fontVariables} h-full antialiased`}
    >
      <body className="grain min-h-full bg-background font-sans text-foreground">
        <AppProviders>
          <a
            href="#contenido"
            className="sr-only-focusable fixed top-4 left-4 z-[100] rounded-xl bg-primary px-4 py-2 font-medium text-primary-foreground shadow-[var(--shadow-float)]"
          >
            Saltar al contenido
          </a>
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
