// From a link or a token address to a report: read the pages, spot the claims, read the chain,
// settle each claim with plain code, then build the Merkle root of the report.
import { CHECKS, type Facts } from "../chain/checks";
import { addressCandidates, classify, findCluster, gatherFacts, isAddress } from "../chain/facts";
import { listedWebsite } from "../chain/listing";
import { explorerUrl, getAccounts, validAddress, type Cluster } from "../chain/rpc";
import { readSite, readTokenDescription } from "../claims/read";
import { spotAll, type Spotter } from "../claims/spot";
import { CLAIM_LABEL, CLAIM_READS, RESULT_LABEL, type Claim, type Result, type Source } from "../claims/types";
import { DEMO_PROJECTS } from "../demo-projects";
import { sha256Hex } from "../hash";
import { SITE_ORIGIN } from "../site";
import { contentHash, reportLeaves, rootOf, subjectHash } from "./leaves";
import type { Report, ReportAnchor, ReportClaim } from "./types";
import type { RecordArgs } from "../registry";

export type CheckInput = { url?: string | null; mint?: string | null; program?: string | null; input?: string | null };

/** One box on the page: a link, a token address, or both separated by a space. */
export function parseInput(raw: CheckInput): { url: string | null; mint: string | null; program: string | null } {
  let url = raw.url?.trim() || null;
  let mint = raw.mint?.trim() || null;
  const program = raw.program?.trim() || null;
  for (const part of (raw.input || "").split(/[\s,]+/).filter(Boolean)) {
    if (isAddress(part) && validAddress(part)) mint = mint || part;
    else if (/\./.test(part)) url = url || part;
  }
  if (mint && !validAddress(mint)) mint = null;
  return { url, mint, program: program && validAddress(program) ? program : null };
}

/** Settles spotted claims against gathered facts. Pure: the same inputs give the same claims. */
export function settle(claims: Claim[], facts: Facts, cluster: Cluster, slot: number, pageNamesToken = true): ReportClaim[] {
  return claims.map((claim, i) => {
    let verdict = CHECKS[claim.type](claim, facts);
    // A promise on a page that does not name this token's address cannot be tied to this mint
    // (it may describe a version on another chain, or another token). Such a promise is never
    // reported as contradicted: the chain value is shown, and the row says why it is not settled.
    const tied = pageNamesToken || claim.sourceKind === "token description" || claim.type === "immutable_program";
    if (!tied && (verdict.result === "contradicted" || verdict.result === "partly")) {
      verdict = {
        ...verdict,
        result: "unchecked",
        chainSays: `The page does not name this token's address, so this promise cannot be tied to this mint. On this mint: ${verdict.chainSays.charAt(0).toLowerCase()}${verdict.chainSays.slice(1)}`,
      };
    }
    // Liquidity is not something Receipts checks. Say so when the quoted sentence mentions it.
    if (/\b(liquidity|lp)\b/i.test(claim.quote)) verdict = { ...verdict, chainSays: `${verdict.chainSays} The sentence also mentions liquidity, which Receipts does not check.` };
    return {
      id: `c${i + 1}`,
      type: claim.type,
      label: CLAIM_LABEL[claim.type],
      quote: claim.quote,
      sourceUrl: claim.sourceUrl,
      sourceKind: claim.sourceKind,
      result: verdict.result,
      resultLabel: RESULT_LABEL[verdict.result],
      chainSays: verdict.chainSays,
      rawValue: verdict.rawValue,
      reads: CLAIM_READS[claim.type],
      account: verdict.account,
      accountLabel: verdict.accountLabel,
      explorerUrl: verdict.account ? explorerUrl(verdict.account, cluster) : null,
      slot,
    };
  });
}

export type BuildOptions = {
  /** Writes the report root to Solana (devnet). Left out in tests and searches. */
  anchor?: (args: RecordArgs) => Promise<{ anchor: ReportAnchor | null; note: string }>;
  /** Reads a site. Swapped in tests. */
  readSiteFn?: typeof readSite;
  /** The model spotter. Without it the pattern spotter reads the pages. */
  model?: Spotter;
};

export async function buildReport(raw: CheckInput, options: BuildOptions = {}): Promise<Report> {
  const input = parseInput(raw);
  const notes: string[] = [];
  const sources: Source[] = [];
  const read = options.readSiteFn || readSite;
  let rawText = "";

  // 1. Read the project's pages, when a link was given.
  if (input.url) {
    const site = await read(input.url);
    sources.push(...site.sources);
    rawText = `${input.url}\n${site.rawText}`;
    if (site.sources.length === 0) notes.push("The link could not be read.");
  }

  // 2. Find the token and its cluster. Real tokens live on mainnet; devnet holds test tokens.
  let mint = input.mint;
  let cluster: Cluster | null = null;
  let program = input.program;
  if (mint) {
    cluster = await findCluster(mint);
    if (!cluster) {
      const probe = await getAccounts("mainnet", [mint]).catch(() => null);
      if (probe?.accounts[0]?.executable) {
        program = program || mint; // the address is a program, not a token
        cluster = "mainnet";
      } else {
        notes.push("The address is not a token mint on Solana mainnet or devnet.");
      }
      mint = null;
    }
  }
  const candidates = addressCandidates(rawText);
  if (!mint && candidates.length > 0) {
    for (const c of ["mainnet", "devnet"] as Cluster[]) {
      const found = await classify(c, candidates).catch(() => ({ mints: [], programs: [] }));
      if (found.mints.length > 0) {
        mint = found.mints[0];
        cluster = c;
        if (found.mints.length > 1) notes.push(`The pages name ${found.mints.length} token addresses. The one named most often was checked.`);
        program = program || found.programs[0] || null;
        break;
      }
      if (!program && found.programs.length > 0 && c === "mainnet") {
        program = found.programs[0];
        cluster = cluster || c;
      }
    }
  }
  cluster = cluster || "mainnet";

  // 3. Read the chain.
  let chain = await gatherFacts(cluster, mint, program);

  // 4. The token's own description, and the project's site when only a token was given.
  const uri = chain.metaplex?.uri || chain.mint?.tokenMetadata?.uri || "";
  let described: string | null = null;
  if (uri) {
    const description = await readTokenDescription(uri);
    if (description.source) sources.push(description.source);
    described = description.website;
  }
  if (mint && !input.url) {
    // Our own devnet test tokens have a test page on this site; real tokens have their listed website.
    const test = DEMO_PROJECTS.find((p) => p.mint === mint);
    const site = test ? `${SITE_ORIGIN}/demo/${test.slug}` : described || (cluster === "mainnet" ? await listedWebsite(mint) : null);
    if (site) {
      const more = await read(site);
      sources.push(...more.sources);
      rawText += `\n${more.rawText}`;
    }
  }
  // A program address named on the pages, for "immutable" claims.
  if (!program) {
    const more = addressCandidates(rawText).filter((a) => a !== mint);
    if (more.length > 0) {
      const found = await classify(cluster, more).catch(() => ({ mints: [], programs: [] }));
      if (found.programs[0]) {
        program = found.programs[0];
        chain = await gatherFacts(cluster, mint, program);
      }
    }
  }

  // 5. Spot the claims. The quote is cut from the page text in code.
  const spotted = await spotAll(sources, options.model);

  // 6. Settle each claim with plain code.
  const facts: Facts = { mint: chain.mint, metaplex: chain.metaplex, program: chain.program };
  // Does a page that was read name this token's address, in its text or its links?
  const siteRead = sources.some((x) => x.kind !== "token description");
  const pageNamesToken = mint && siteRead ? rawText.includes(mint) : null;
  let otherTokensNamed: string[] = [];
  if (pageNamesToken === false) {
    const others = addressCandidates(rawText).filter((a) => a !== mint);
    otherTokensNamed = others.length ? (await classify(cluster, others).catch(() => ({ mints: [], programs: [] }))).mints.slice(0, 3) : [];
    notes.push(
      `The pages read do not name this token's address${otherTokensNamed.length ? ` (they name ${otherTokensNamed.map((a) => `${a.slice(0, 4)}…${a.slice(-4)}`).join(", ")})` : ""}. Their promises may describe another token, so none of them is reported as contradicted.`,
    );
  }
  const claims = settle(spotted.claims, facts, cluster, chain.slot, pageNamesToken !== false);
  const counts: Record<Result, number> = { holds: 0, contradicted: 0, partly: 0, unchecked: 0 };
  for (const c of claims) counts[c.result]++;

  let status: Report["status"] = "claims";
  let statusText = `${claims.length} checkable ${claims.length === 1 ? "claim" : "claims"} found.`;
  if (sources.length === 0) {
    status = "no_pages";
    statusText = "No page or token description could be read, so there is nothing to compare with the chain.";
  } else if (claims.length === 0) {
    status = "no_claims";
    statusText = "No checkable claims found.";
  }
  if (!chain.mint && status === "claims") notes.push("No token mint was found, so claims about the token could not be checked.");

  const token = chain.mint
    ? {
        mint: chain.mint.address,
        name: chain.metaplex?.name || chain.mint.tokenMetadata?.name || "",
        symbol: chain.metaplex?.symbol || chain.mint.tokenMetadata?.symbol || "",
        program: chain.mint.tokenProgram,
        explorerUrl: explorerUrl(chain.mint.address, cluster),
      }
    : null;

  // 7. The Merkle root of the report, and its record on Solana.
  const leaves = reportLeaves({ cluster, slot: chain.slot, status, token, input }, claims);
  const root = rootOf(leaves);
  let anchor: ReportAnchor | null = null;
  let anchorNote = "";
  if (options.anchor && claims.length > 0) {
    try {
      const written = await options.anchor({
        root,
        contentHash: contentHash(leaves),
        subjectHash: subjectHash({ token, input }),
        leafCount: leaves.length,
        claimCount: claims.length,
      });
      anchor = written.anchor;
      anchorNote = written.note;
    } catch (err) {
      anchorNote = /429|too many requests/i.test(String(err))
        ? "The devnet node was busy, so this report's root was not written to Solana. Run the check again in a minute."
        : "This report's root could not be written to Solana just now. Run the check again in a minute.";
    }
  }

  return {
    id: sha256Hex(`${root}:${input.url || ""}`).slice(0, 16),
    version: 1,
    createdAt: new Date().toISOString(),
    input,
    cluster,
    slot: chain.slot,
    token,
    projectProgram: chain.program ? { address: chain.program.address, explorerUrl: explorerUrl(chain.program.address, cluster) } : null,
    sources: sources.map((s) => ({ url: s.url, kind: s.kind, reader: s.reader, title: s.title, chars: s.text.length })),
    claims,
    counts,
    status,
    statusText,
    leaves,
    root,
    anchor,
    anchorNote,
    spotter: spotted.spotter,
    pageNamesToken,
    otherTokensNamed,
    notes,
    testToken: cluster === "devnet",
  };
}
