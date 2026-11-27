import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";

import { Nav } from "@/components/Nav";
import "./globals.css";

const sans = IBM_Plex_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"], variable: "--font-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono" });
const serif = Newsreader({ subsets: ["latin", "latin-ext"], weight: ["500", "600"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: "Provenance Receipts",
  description: "Prove which sources an AI answer came from, with a Merkle receipt anchored on Solana.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <body>
        <div className="solbar" />
        <div className="shell">
          <header className="top">
            <a className="brand" href="/">
              <span className="brand-name">Provenance Receipts</span>
              <span className="brand-mark">SOLANA DEVNET</span>
            </a>
            <Nav />
          </header>
          {children}
          <footer className="foot">
            Open source, MIT licence. Sample documents are synthetic. Devnet only: no real funds are used.
          </footer>
        </div>
      </body>
    </html>
  );
}
