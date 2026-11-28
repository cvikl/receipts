// The Merkle root of one report. Runs the same in the browser and on the server, so anyone
// holding a report can recompute the root and look it up on Solana.
import { sha256Hex } from "../hash";
import { hashLeaf, merkleRoot } from "../merkle";
import type { Report, ReportClaim } from "./types";

/** Stable JSON: keys sorted, so the same content always gives the same bytes. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export type Leaf = { kind: "report" | "claim"; preimage: string; hash: string };

type Head = Pick<Report, "cluster" | "slot" | "status"> & { token: { mint: string } | null; input: Report["input"] };
type ClaimPart = Pick<ReportClaim, "type" | "quote" | "sourceUrl" | "result" | "rawValue" | "account" | "slot">;

/** One leaf for the report itself, then one per claim: quote, claim type, chain value, account, slot. */
export function reportLeaves(head: Head, claims: ClaimPart[]): Leaf[] {
  const first = canonical({
    kind: "report",
    format: "receipts-report/1",
    mint: head.token?.mint ?? null,
    cluster: head.cluster,
    slot: head.slot,
    status: head.status,
    link: head.input.url,
  });
  const rest = claims.map((c) =>
    canonical({
      kind: "claim",
      claimType: c.type,
      quote: c.quote,
      source: c.sourceUrl,
      result: c.result,
      chainValue: c.rawValue,
      account: c.account,
      slot: c.slot,
    }),
  );
  return [first, ...rest].map((preimage, i) => ({ kind: i === 0 ? "report" : "claim", preimage, hash: hashLeaf(preimage) }));
}

export function rootOf(leaves: Leaf[]): string {
  return merkleRoot(leaves.map((l) => l.hash));
}

/** Recomputes the root from what a report shows. An edited quote or result gives a different root. */
export function recomputeRoot(report: Pick<Report, "cluster" | "slot" | "status" | "token" | "input" | "claims">): string {
  return rootOf(reportLeaves(report, report.claims));
}

export function subjectHash(report: { token: { mint: string } | null; input: Report["input"] }): string {
  return sha256Hex(report.token?.mint || report.input.url || "no subject");
}

export function contentHash(leaves: Leaf[]): string {
  return sha256Hex(leaves.map((l) => l.preimage).join("\n"));
}
