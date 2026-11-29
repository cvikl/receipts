"use client";

import Link from "next/link";

const REPO = "https://github.com/cvikl/receipts";

export function Nav() {
  return (
    <nav className="nav" aria-label="Main">
      <Link href="/#how">How it works</Link>
      <Link href="/#agents">For agents</Link>
      <Link href="/#deck">Deck</Link>
      <a className="nav-out" href={REPO} target="_blank" rel="noreferrer">
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4" />
        </svg>
        <span>Source</span>
      </a>
    </nav>
  );
}
