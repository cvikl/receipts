import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";

import { Nav } from "@/components/Nav";
import "./globals.css";

const sans = IBM_Plex_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"], variable: "--font-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Provenance Receipts",
  description: "Every AI answer gets a receipt on Solana that proves which passages it was drawn from, so a lawyer or auditor can check it later.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <div className="solbar" />
        <div className="shell">
          <header className="top">
            <a className="brand" href="/">
              <span className="brand-name">Provenance Receipts</span>
              <span className="brand-mark">Dev3pack hackathon, on Solana devnet</span>
            </a>
            <Nav />
          </header>
          {children}
          <footer className="foot">
            Open source, MIT licence. Devnet only: no real funds are used. The GDPR text is public law, taken unchanged from legislation.gov.uk; the contract pack is invented.
          </footer>
        </div>
      </body>
    </html>
  );
}
