import type { ClaimType, Result, SourceKind } from "../claims/types";
import type { Cluster } from "../chain/rpc";

export type ReportClaim = {
  id: string;
  type: ClaimType;
  label: string;
  /** The project's own words, cut from the page. */
  quote: string;
  sourceUrl: string;
  sourceKind: SourceKind;
  result: Result;
  resultLabel: string;
  /** What the chain shows, in plain words. */
  chainSays: string;
  /** The raw value read from the account, as "field: value". */
  rawValue: string;
  /** What was read to settle it. */
  reads: string;
  account: string | null;
  accountLabel: string | null;
  explorerUrl: string | null;
  slot: number;
};

export type ReportSource = { url: string; kind: SourceKind; reader: string; title: string; chars: number };

/** Where the report's Merkle root was written. */
export type ReportAnchor = {
  cluster: "devnet";
  program: string;
  publisher: string;
  account: string;
  signature: string;
  slot: number | null;
  explorerTx: string;
  explorerAccount: string;
};

export type Report = {
  id: string;
  version: 1;
  createdAt: string;
  input: { url: string | null; mint: string | null; program: string | null };
  cluster: Cluster | null;
  slot: number | null;
  token: { mint: string; name: string; symbol: string; program: "token" | "token-2022"; explorerUrl: string } | null;
  projectProgram: { address: string; explorerUrl: string } | null;
  sources: ReportSource[];
  claims: ReportClaim[];
  counts: Record<Result, number>;
  /** "claims": at least one checkable claim. "no_claims": pages were read, nothing checkable was said. */
  status: "claims" | "no_claims" | "no_pages" | "no_token";
  statusText: string;
  /** Merkle leaves of this report: one for the report, one per claim. */
  leaves: { kind: "report" | "claim"; preimage: string; hash: string }[];
  /** Merkle root over the leaves. This is what is written to Solana. */
  root: string;
  anchor: ReportAnchor | null;
  anchorNote: string;
  /** How the claims were spotted on the pages. */
  spotter: "model" | "patterns";
  /** True when a page that was read names this token's address. Null when no page was read. */
  pageNamesToken: boolean | null;
  otherTokensNamed: string[];
  notes: string[];
  testToken: boolean;
};
