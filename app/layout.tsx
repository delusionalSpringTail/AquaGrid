import type { Metadata } from "next";
import { Hind_Siliguri, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

const hindSiliguri = Hind_Siliguri({
  variable: "--font-hind-siliguri",
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "AquaGrid — Flood Disaster Command Center",
  description:
    "Real-time 3D flood response and SOS dispatch console for the Sylhet–Chhatak–Sunamganj Surma River corridor.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} ${hindSiliguri.variable} dark`}
    >
      <body className="min-h-screen bg-[#050A12] text-[#F1F5F9] font-sans antialiased selection:bg-[#22D3EE]/25 selection:text-[#F1F5F9]">
        {children}
      </body>
    </html>
  );
}
