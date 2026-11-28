"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav">
      <Link href="/" aria-current={path === "/" ? "page" : undefined}>
        Replay
      </Link>
      <Link href="/verify" aria-current={path?.startsWith("/verify") ? "page" : undefined}>
        Verify
      </Link>
    </nav>
  );
}
