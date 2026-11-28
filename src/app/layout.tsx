import type { Metadata } from "next";
import { IBM_Plex_Mono, Instrument_Sans, Newsreader } from "next/font/google";

import { Nav } from "@/components/Nav";
import "./globals.css";

const serif = Newsreader({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-serif" });
const sans = Instrument_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Receipts: what they said, and what the chain says",
  description: "Receipts reads what a Solana project promises, quotes each promise word for word, and puts it beside what the chain shows.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <div className="guides" aria-hidden />
        <header className="top">
          <div className="top-in">
            <a className="brand" href="/">
              <svg className="brand-mark" viewBox="0 0 20 24" aria-hidden>
                <path d="M2.5 1.5h15v20l-2.5-1.8-2.5 1.8-2.5-1.8-2.5 1.8-2.5-1.8-2.5 1.8z" />
                <path d="M6 7.5h8M6 11.5h8M6 15.5h4.5" />
              </svg>
              <span className="brand-name">Receipts</span>
            </a>
            <Nav />
          </div>
        </header>
        {children}
        <footer className="foot">
          <div className="foot-in">
            <span>MIT licence. Tokens are read from Solana mainnet; report roots are written to devnet with test funds. A report is a record of what was said and what the chain shows, not advice.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
