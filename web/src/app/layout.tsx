import type { Metadata, Viewport } from "next";
import { Noto_Sans, Noto_Sans_Devanagari } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const sans = Noto_Sans({ variable: "--font-sans-latin", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const deva = Noto_Sans_Devanagari({ variable: "--font-deva", subsets: ["devanagari"], weight: ["400", "600", "700"] });

export const metadata: Metadata = {
  title: "Kavach: UPI scam check",
  description: "Check an SMS, WhatsApp message, QR code or UPI request for scams in under a second. Hindi and English.",
};

export const viewport: Viewport = { themeColor: "#0b1f4b", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${deva.variable}`}>
      <body>
        <header className="topbar">
          <div className="wrap topbar-in">
            <Link href="/" className="brand" aria-label="Kavach home">
              <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z" fill="#e0115f" />
                <path d="M8.5 12.2l2.4 2.4 4.8-5" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Kavach</span>
              <span className="brand-hi" lang="hi">कवच</span>
            </Link>
            <nav aria-label="Main">
              <Link href="/">Check</Link>
              <Link href="/call">Call guard</Link>
              <Link href="/dashboard">Live</Link>
              <Link href="/review">Review</Link>
            </nav>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="wrap foot">
          Kavach gives a warning, not a guarantee. If you lost money, call the cyber fraud helpline <b>1930</b> or report at cybercrime.gov.in.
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
