// Gathers the chain facts a report is settled from, in as few reads as possible.
import {
  applyProgramData,
  decodeMetaplex,
  decodeMint,
  decodeProgram,
  isMintAccount,
  metaplexAddress,
  type MetaplexFacts,
  type MintFacts,
  type ProgramFacts,
} from "./accounts";
import { getAccounts, getEpoch, type Cluster } from "./rpc";

const BASE58 = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;

// Addresses that appear on almost every page and are never the project's own token or program.
const COMMON = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  "11111111111111111111111111111111",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s",
  "ComputeBudget111111111111111111111111111111",
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  "JUP6LgpaM4hSBZ4XqUuYkBf1Jf3vUeGZCKJbVQPb9tS4",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P",
]);

export function isAddress(s: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());
}

/** Every base58 string on the page that could be an address, most frequent first. */
export function addressCandidates(text: string, limit = 40): string[] {
  const counts = new Map<string, number>();
  for (const m of text.match(BASE58) || []) {
    if (COMMON.has(m)) continue;
    counts.set(m, (counts.get(m) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([a]) => a).slice(0, limit);
}

/** Sorts candidates into token mints and programs by reading them from the chain. */
export async function classify(cluster: Cluster, candidates: string[]): Promise<{ mints: string[]; programs: string[] }> {
  if (candidates.length === 0) return { mints: [], programs: [] };
  const { accounts } = await getAccounts(cluster, candidates);
  const mints: string[] = [];
  const programs: string[] = [];
  accounts.forEach((a) => {
    if (!a) return;
    if (isMintAccount(a.owner, a.data)) mints.push(a.address);
    else if (a.executable) programs.push(a.address);
  });
  return { mints, programs };
}

export type ChainFacts = {
  cluster: Cluster;
  slot: number;
  epoch: number;
  mint: MintFacts | null;
  metaplex: MetaplexFacts | null;
  program: ProgramFacts | null;
};

export async function gatherFacts(cluster: Cluster, mint: string | null, program: string | null): Promise<ChainFacts> {
  const wanted: string[] = [];
  if (mint) wanted.push(mint, metaplexAddress(mint));
  if (program) wanted.push(program);
  const [epoch, read] = await Promise.all([getEpoch(cluster), getAccounts(cluster, wanted)]);
  const facts: ChainFacts = { cluster, slot: read.slot, epoch, mint: null, metaplex: null, program: null };
  let i = 0;
  if (mint) {
    const m = read.accounts[i++];
    const meta = read.accounts[i++];
    if (m && isMintAccount(m.owner, m.data)) facts.mint = decodeMint(mint, m.owner, m.data, epoch);
    if (meta) {
      const decoded = decodeMetaplex(meta.address, meta.owner, meta.data);
      if (decoded && decoded.mint === mint) facts.metaplex = decoded;
    }
  }
  if (program) {
    const p = read.accounts[i++];
    const decoded = p ? decodeProgram(program, p.owner, p.executable, p.data) : null;
    if (decoded?.programData) {
      const second = await getAccounts(cluster, [decoded.programData]);
      const data = second.accounts[0];
      facts.program = data ? applyProgramData(decoded, data.owner, data.data) : { ...decoded, loader: "unknown" };
    } else {
      facts.program = decoded;
    }
  }
  return facts;
}

/** Finds which cluster a mint lives on: mainnet first, devnet for test tokens. */
export async function findCluster(mint: string): Promise<Cluster | null> {
  for (const cluster of ["mainnet", "devnet"] as Cluster[]) {
    try {
      const { accounts } = await getAccounts(cluster, [mint]);
      const a = accounts[0];
      if (a && isMintAccount(a.owner, a.data)) return cluster;
    } catch {
      // try the next cluster
    }
  }
  return null;
}
