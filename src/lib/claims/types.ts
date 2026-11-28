// The fixed list of claim types Receipts checks. Each one can be settled from public chain data.
export const CLAIM_TYPES = [
  "mint_renounced",
  "freeze_revoked",
  "total_supply",
  "zero_tax",
  "no_backdoors",
  "immutable_program",
  "metadata_locked",
] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

export const CLAIM_LABEL: Record<ClaimType, string> = {
  mint_renounced: "Mint renounced",
  freeze_revoked: "Freeze authority revoked",
  total_supply: "Total supply",
  zero_tax: "No tax",
  no_backdoors: "No backdoors",
  immutable_program: "Immutable contracts",
  metadata_locked: "Metadata locked",
};

/** What the check reads, in plain words. Shown on the page and returned to agents. */
export const CLAIM_READS: Record<ClaimType, string> = {
  mint_renounced: "The mint authority on the token's mint account",
  freeze_revoked: "The freeze authority on the token's mint account",
  total_supply: "Supply and decimals on the token's mint account",
  zero_tax: "The Token-2022 transfer fee on the mint account",
  no_backdoors: "Permanent delegate, transfer hook and default account state on the mint account",
  immutable_program: "The upgrade authority of the project's program",
  metadata_locked: "The mutable flag on the token's metadata",
};

/** Claim types settled from token and program accounts alone. */
export const ON_CHAIN_TYPES: ClaimType[] = [
  "mint_renounced",
  "freeze_revoked",
  "total_supply",
  "zero_tax",
  "no_backdoors",
  "immutable_program",
  "metadata_locked",
];

export type SourceKind = "website" | "docs" | "token description";

export type Source = {
  url: string;
  kind: SourceKind;
  /** How the text was read. */
  reader: "firecrawl" | "fetch" | "chain metadata";
  title: string;
  text: string;
};

/** A claim as found on a page. The quote is always a slice of the source text. */
export type Claim = {
  type: ClaimType;
  quote: string;
  /** Offsets of the quote inside the source text. */
  start: number;
  end: number;
  sourceUrl: string;
  sourceKind: SourceKind;
  /** Parsed value where the claim carries one: a supply figure, or "all" for "all authorities". */
  value?: string;
  spottedBy: "patterns" | "model";
};

export type Result = "holds" | "contradicted" | "partly" | "unchecked";

export const RESULT_LABEL: Record<Result, string> = {
  holds: "Holds",
  contradicted: "Contradicted by the chain",
  partly: "Partly holds",
  unchecked: "Cannot be checked from public data",
};
