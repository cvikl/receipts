import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Report } from "./types";

function dir(): string {
  const base = process.env.RECEIPTS_DIR || path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data");
  const d = path.join(base, "reports");
  mkdirSync(d, { recursive: true });
  return d;
}

export function validId(id: string): boolean {
  return /^[a-f0-9]{16}$/.test(id);
}

export function saveReport(report: Report): void {
  try {
    writeFileSync(path.join(dir(), `${report.id}.json`), JSON.stringify(report));
    // The shareable /t/<mint> address follows the latest report that has rows and a record on chain.
    // A run that read nothing cannot replace a full report.
    const pointer = report.token ? path.join(dir(), `mint-${report.token.mint}.txt`) : null;
    if (pointer && ((report.claims.length > 0 && report.anchor) || !existsSync(pointer))) writeFileSync(pointer, report.id);
  } catch {
    // A read-only disk must not break the check itself.
  }
}

export function loadReport(id: string): Report | null {
  if (!validId(id)) return null;
  try {
    const file = path.join(dir(), `${id}.json`);
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Report) : null;
  } catch {
    return null;
  }
}

/** The id of the latest report for a mint, for the shareable /t/<mint> address. */
export function latestForMint(mint: string): string | null {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return null;
  try {
    const file = path.join(dir(), `mint-${mint}.txt`);
    const id = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
    return validId(id) ? id : null;
  } catch {
    return null;
  }
}
