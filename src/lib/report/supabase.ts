// Report cache in Supabase, by mint. Every call is short and guarded: if Supabase is slow or
// down, the check itself carries on and the report is still kept on this server's disk.
import type { Report } from "./types";

const TIMEOUT_MS = 4000;

export function supabaseEnabled(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function call(path: string, init: RequestInit = {}): Promise<Response> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...(init.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Stores a report. Never throws. */
export async function cacheReport(report: Report): Promise<boolean> {
  if (!supabaseEnabled()) return false;
  try {
    const res = await call("reports", {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        id: report.id,
        mint: report.token?.mint ?? null,
        cluster: report.cluster,
        input_url: report.input.url,
        status: report.status,
        holds: report.counts.holds,
        contradicted: report.counts.contradicted,
        partly: report.counts.partly,
        unchecked: report.counts.unchecked,
        root: report.root,
        created_at: report.createdAt,
        report,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function one(query: string): Promise<Report | null> {
  if (!supabaseEnabled()) return null;
  try {
    const res = await call(`reports?select=report&${query}&limit=1`);
    if (!res.ok) return null;
    const rows = (await res.json()) as { report: Report }[];
    return rows[0]?.report || null;
  } catch {
    return null;
  }
}

export function cachedById(id: string): Promise<Report | null> {
  return /^[a-f0-9]{16}$/.test(id) ? one(`id=eq.${id}`) : Promise.resolve(null);
}

/** The latest full report for a mint that is at most `maxAgeMs` old. */
export function cachedByMint(mint: string, maxAgeMs: number): Promise<Report | null> {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return Promise.resolve(null);
  const since = new Date(Date.now() - maxAgeMs).toISOString();
  return one(`mint=eq.${mint}&status=eq.claims&root=not.is.null&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc`);
}

/** How many reports the cache holds. Null when Supabase is off or not answering. */
export async function cacheCount(): Promise<number | null> {
  if (!supabaseEnabled()) return null;
  try {
    const res = await call("reports?select=id", { method: "HEAD", headers: { prefer: "count=exact" } });
    const range = res.headers.get("content-range") || "";
    const n = Number(range.split("/")[1]);
    return res.ok && Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}
