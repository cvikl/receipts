"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const REPO = "https://github.com/cvikl/receipts";

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      <Link href="/" aria-current={path === "/" ? "page" : undefined}>
        Recorded run
      </Link>
      <Link href="/verify" aria-current={path?.startsWith("/verify") ? "page" : undefined}>
        Verifier
      </Link>
      <a className="nav-out" href={REPO} target="_blank" rel="noreferrer">
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4" />
        </svg>
        <span>Source</span>
      </a>
    </nav>
  );
}
