import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Noto_Sans_Devanagari, Plus_Jakarta_Sans } from "next/font/google";
import { NavbarFallback, NavbarInner } from "@/components/Navbar";
import { ScrollProgress } from "@/components/ScrollProgress";
import { IconPhone } from "@/components/Icons";
import "./globals.css";

const inter = Inter({ variable: "--font-sans-latin", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-display", subsets: ["latin"], weight: ["500", "600", "700", "800"] });
const deva = Noto_Sans_Devanagari({ variable: "--font-deva", subsets: ["devanagari"], weight: ["400", "500", "600", "700"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "Kavach (कवच) · UPI Scam Shield",
  description: "Inspect SMS, WhatsApp messages, screenshots, QR codes, and UPI collect requests for scams in under a second. Hindi and English.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e8eff8" },
    { media: "(prefers-color-scheme: dark)", color: "#081122" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${inter.variable} ${jakarta.variable} ${deva.variable} ${mono.variable}`}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: "try{var t=localStorage.getItem('kavach-theme');document.documentElement.dataset.theme=t==='dark'?'dark':'light'}catch(e){}",
          }}
        />
      </head>
      <body>
        <a href="#main-content" className="skip-link">Skip to main content</a>
        <ScrollProgress />
        <Suspense fallback={<NavbarFallback />}>
          <NavbarInner />
        </Suspense>
        <main id="main-content" className="wrap main-content">{children}</main>
        <footer className="foot">
          <div className="wrap foot-in">
            <div>
              <strong>Kavach (कवच)</strong> gives an automated risk warning, not a guarantee. Never share OTP, PIN, or CVV with anyone.
            </div>
            <div className="row-tight">
              <a href="tel:1930" className="helpline-pill">
                <IconPhone size={14} />
                <span>Helpline 1930</span>
              </a>
              <a href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer">
                cybercrime.gov.in
              </a>
            </div>
          </div>
        </footer>
        <script
          dangerouslySetInnerHTML={{
            __html: "if('serviceWorker' in navigator){addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}))}",
          }}
        />
      </body>
    </html>
  );
}
