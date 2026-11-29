// The one entry point the page, the HTTP endpoint and the MCP tool all call.
import { buildReport, parseInput, type CheckInput } from "./build";
import { loadExample } from "./examples";
import { modelEnabled, spotWithModel } from "../claims/model";
import { anchorRoot } from "./record";
import { SITE_ORIGIN } from "../site";
import { saveReport } from "./store";
import { cacheReport, cachedByMint } from "./supabase";
import type { Report } from "./types";

const cache = new Map<string, { at: number; report: Report }>();
const CACHE_MS = 10 * 60_000;
const hits = new Map<string, number[]>();

export class TooManyRequests extends Error {}
export class BadInput extends Error {}

/** A small per-caller limit: every check reads pages and the chain on our account. */
export function allow(caller: string, perMinute = 8): boolean {
  const now = Date.now();
  const recent = (hits.get(caller) || []).filter((t) => now - t < 60_000);
  if (recent.length >= perMinute) return false;
  recent.push(now);
  hits.set(caller, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

export async function check(raw: CheckInput, caller: string): Promise<Report> {
  const input = parseInput(raw);
  if (!input.url && !input.mint && !input.program) throw new BadInput("Give a token address or a project link.");
  const key = JSON.stringify(input);
  const example = loadExample(input);
  if (example) return example;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.report;
  // A check by token address alone is answered from the Supabase cache when a full report for
  // that mint is at most ten minutes old (this also holds across restarts of this server).
  if (input.mint && !input.url && !input.program) {
    const stored = await cachedByMint(input.mint, CACHE_MS);
    if (stored && stored.anchor) {
      cache.set(key, { at: Date.now(), report: stored });
      return stored;
    }
  }
  if (!allow(caller)) throw new TooManyRequests("Too many checks from this address in the last minute. Try again shortly.");
  const report = await buildReport(input, { anchor: anchorRoot, model: modelEnabled() ? spotWithModel : undefined });
  saveReport(report);
  await cacheReport(report);
  // A report whose root could not be written is not kept in the cache: the next run tries again.
  if (report.claims.length === 0 || report.anchor) cache.set(key, { at: Date.now(), report });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return report;
}

/** The compact answer an agent acts on. */
export function forAgent(report: Report) {
  const { holds, contradicted, partly, unchecked } = report.counts;
  return {
    token: report.token ? { mint: report.token.mint, name: report.token.name, symbol: report.token.symbol } : null,
    cluster: report.cluster,
    slot: report.slot,
    status: report.status,
    summary:
      report.status === "claims"
        ? `${report.claims.length} checkable claims: ${holds} hold, ${contradicted} contradicted by the chain, ${partly} partly hold, ${unchecked} cannot be checked from public data.`
        : report.statusText,
    any_contradicted: contradicted > 0,
    page_names_this_token: report.pageNamesToken,
    notes: report.notes,
    claims: report.claims.map((c) => ({
      claim: c.label,
      they_said: c.quote,
      found_at: c.sourceUrl,
      result: c.resultLabel,
      the_chain_says: c.chainSays,
      account: c.account,
      explorer: c.explorerUrl,
      raw_value: c.rawValue,
      slot: c.slot,
    })),
    report_root: report.root,
    root_on_solana: report.anchor ? { cluster: report.anchor.cluster, transaction: report.anchor.explorerTx, account: report.anchor.account } : null,
    test_token: report.testToken,
    report_url: `${SITE_ORIGIN}/r/${report.id}`,
    note: "A record of what was said and what the chain shows at the slot named. Not an endorsement and not advice.",
  };
}
