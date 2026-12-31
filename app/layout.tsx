import type { Metadata } from "next";
import { Hind_Siliguri, JetBrains_Mono, Outfit } from "next/font/google";
import "./globals.css";
import ServiceWorkerRegistrar from "@/components/ServiceWorkerRegistrar";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

const hindSiliguri = Hind_Siliguri({
  variable: "--font-hind-siliguri",
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://aquagrid-web.vercel.app"),
  title: "AquaGrid — Flood Disaster Command Center",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
  description:
    "Real-time flood response and SOS dispatch console for the Sylhet–Chhatak–Sunamganj Surma River corridor.",
  openGraph: {
    title: "AquaGrid — Real-Time Flood Rescue Command Center",
    description:
      "AI-ranked SOS queue, flood-aware road/boat routing, offline-first citizen SOS and live shelter capacity for the Surma River Basin.",
    url: "https://aquagrid-web.vercel.app",
    siteName: "AquaGrid",
    type: "website",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "AquaGrid flood rescue command dashboard" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AquaGrid — Real-Time Flood Rescue Command Center",
    description:
      "AI-ranked SOS queue, flood-aware road/boat routing and offline-first citizen SOS for the Surma River Basin.",
    images: ["/og.jpg"],
  },
};

// Runs before first paint so the saved theme applies with no flash or
// hydration mismatch. UI-only preference; defaults to dark.
const themeInitScript = `(function(){try{var t=localStorage.getItem("aquagrid_theme");document.documentElement.dataset.theme=t==="light"?"light":"dark";}catch(e){document.documentElement.dataset.theme="dark";}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${outfit.variable} ${jetbrainsMono.variable} ${hindSiliguri.variable}`}
    >
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased selection:bg-[#38BDF8]/25">
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}
