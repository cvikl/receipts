// One pure function per claim type. Facts in, verdict out. No network, no model, no clock.
// Wording rules: say what the chain shows. Never "scam", "rug", "fraud", "safe" or "false".
import type { MetaplexFacts, MintFacts, ProgramFacts } from "./accounts";
import type { Claim, ClaimType, Result } from "../claims/types";

export type Facts = {
  mint: MintFacts | null;
  metaplex: MetaplexFacts | null;
  program: ProgramFacts | null;
};

export type Verdict = {
  result: Result;
  /** One or two plain sentences: what the chain shows. */
  chainSays: string;
  /** The account a reader can open to check it. */
  account: string | null;
  accountLabel: string | null;
  /** The raw value read from that account, as "field: value". */
  rawValue: string;
};

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function noMint(): Verdict {
  return { result: "unchecked", chainSays: "No token mint was found for this project, so there is no account to read.", account: null, accountLabel: null, rawValue: "" };
}

export function formatUnits(amount: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = amount / base;
  const frac = amount % base;
  const wholeText = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (frac === 0n) return wholeText;
  const fracText = frac.toString().padStart(decimals, "0").replace(/0+$/, "").slice(0, 4);
  return fracText ? `${wholeText}.${fracText}` : wholeText;
}

export function checkMintRenounced(claim: Pick<Claim, "value">, f: Facts): Verdict {
  const m = f.mint;
  if (!m) return noMint();
  const at = { account: m.address, accountLabel: "Mint account", rawValue: `mintAuthority: ${m.mintAuthority ?? "null"}` };
  if (m.mintAuthority) {
    return { result: "contradicted", chainSays: `The mint authority is ${short(m.mintAuthority)}. That key can still create new tokens.`, ...at };
  }
  if (claim.value === "all" && m.freezeAuthority) {
    return {
      result: "partly",
      chainSays: `The mint authority is empty, so no new tokens can be created. The freeze authority is still ${short(m.freezeAuthority)}, and that key can freeze wallets.`,
      ...at,
    };
  }
  return { result: "holds", chainSays: "The mint authority is empty. Nobody can create new tokens.", ...at };
}

export function checkFreezeRevoked(_claim: Pick<Claim, "value">, f: Facts): Verdict {
  const m = f.mint;
  if (!m) return noMint();
  const at = { account: m.address, accountLabel: "Mint account", rawValue: `freezeAuthority: ${m.freezeAuthority ?? "null"}` };
  if (m.freezeAuthority) {
    return { result: "contradicted", chainSays: `The freeze authority is ${short(m.freezeAuthority)}. That key can freeze any holder's tokens.`, ...at };
  }
  return { result: "holds", chainSays: "The freeze authority is empty. Nobody can freeze a holder's tokens.", ...at };
}

/** "1 billion", "1,000,000,000", "1B", "100M", "1 000 000" -> whole tokens. */
export function parseSupply(text: string): bigint | null {
  const m = text.toLowerCase().match(/(\d[\d,._ ]*\d|\d)\s*(thousand|million|billion|trillion|mm|bn|k|m|b|t)?\b/);
  if (!m) return null;
  let digits = m[1].replace(/[ _]/g, "");
  const unit = m[2];
  let scale = 1;
  if (unit === "k" || unit === "thousand") scale = 1e3;
  else if (unit === "m" || unit === "mm" || unit === "million") scale = 1e6;
  else if (unit === "b" || unit === "bn" || unit === "billion") scale = 1e9;
  else if (unit === "t" || unit === "trillion") scale = 1e12;
  if (unit) {
    // With a unit the number is small and may carry a decimal point: "1.5 billion".
    const n = Number(digits.replace(/,/g, "."));
    if (!Number.isFinite(n) || n <= 0) return null;
    return BigInt(Math.round(n * scale));
  }
  digits = digits.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digits) || digits.length > 20) return null;
  const n = BigInt(digits);
  return n > 0n ? n : null;
}

export function checkTotalSupply(claim: Pick<Claim, "value">, f: Facts): Verdict {
  const m = f.mint;
  if (!m) return noMint();
  const at = { account: m.address, accountLabel: "Mint account", rawValue: `supply: ${m.supply.toString()}, decimals: ${m.decimals}` };
  const claimed = claim.value ? parseSupply(claim.value) : null;
  const actualText = formatUnits(m.supply, m.decimals);
  if (claimed === null) {
    return { result: "unchecked", chainSays: `The supply on the mint account is ${actualText}. The page does not give a figure that can be compared.`, ...at };
  }
  const actualWhole = m.supply / 10n ** BigInt(m.decimals);
  const claimedText = claimed.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  // Within 0.1% counts as the same figure (rounding in the page text).
  const diff = actualWhole > claimed ? actualWhole - claimed : claimed - actualWhole;
  if (diff * 1000n <= claimed) {
    const exact = diff === 0n ? "" : ` The page's figure, ${claimedText}, is rounded; the two agree to within 0.1%.`;
    return { result: "holds", chainSays: `The supply on the mint account is ${actualText}.${exact}`, ...at };
  }
  if (actualWhole < claimed && !m.mintAuthority) {
    return {
      result: "partly",
      chainSays: `The supply on the mint account is ${actualText}, lower than the ${claimedText} on the page. The mint authority is empty, so the difference is tokens that were burned.`,
      ...at,
    };
  }
  return { result: "contradicted", chainSays: `The supply on the mint account is ${actualText}. The page says ${claimedText}.`, ...at };
}

export function checkZeroTax(_claim: Pick<Claim, "value">, f: Facts): Verdict {
  const m = f.mint;
  if (!m) return noMint();
  const at = {
    account: m.address,
    accountLabel: "Mint account",
    rawValue: m.transferFee
      ? `transferFeeBasisPoints: ${m.transferFee.bps}, maximumFee: ${m.transferFee.maxFee.toString()}, transferFeeConfigAuthority: ${m.transferFee.configAuthority ?? "null"}`
      : m.tokenProgram === "token"
        ? "owner: SPL Token program (no extensions)"
        : "TransferFeeConfig: not present",
  };
  if (m.tokenProgram === "token") {
    return { result: "holds", chainSays: "The token uses the original SPL Token program, which has no transfer fee. Transfers move the full amount.", ...at };
  }
  const fee = m.transferFee;
  if (!fee) {
    return { result: "holds", chainSays: "The mint has no Token-2022 transfer fee extension. Transfers move the full amount.", ...at };
  }
  const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
  if (fee.bps > 0) {
    return {
      result: "contradicted",
      chainSays: `The mint has a Token-2022 transfer fee of ${pct(fee.bps)}, taken from every transfer.`,
      ...at,
    };
  }
  if (fee.newerBps > 0) {
    return {
      result: "partly",
      chainSays: `The transfer fee is 0% now. A fee of ${pct(fee.newerBps)} is already set to start at epoch ${fee.newerEpoch}.`,
      ...at,
    };
  }
  if (fee.configAuthority) {
    return {
      result: "partly",
      chainSays: `The transfer fee is 0% now. The fee extension is on the mint, and ${short(fee.configAuthority)} can raise it.`,
      ...at,
    };
  }
  return { result: "holds", chainSays: "The transfer fee is 0% and no key can change it.", ...at };
}

export function checkNoBackdoors(_claim: Pick<Claim, "value">, f: Facts): Verdict {
  const m = f.mint;
  if (!m) return noMint();
  const at = {
    account: m.address,
    accountLabel: "Mint account",
    rawValue: `permanentDelegate: ${m.permanentDelegate ?? "null"}, transferHook: ${m.transferHookProgram ?? "null"}, defaultAccountState: ${m.defaultFrozen ? "frozen" : "initialized"}, freezeAuthority: ${m.freezeAuthority ?? "null"}`,
  };
  const found: string[] = [];
  if (m.permanentDelegate) found.push(`a permanent delegate (${short(m.permanentDelegate)}) that can move or burn any holder's tokens`);
  if (m.transferHookProgram) found.push(`a transfer hook (${short(m.transferHookProgram)}), a program that runs on every transfer`);
  if (m.defaultFrozen) found.push("new token accounts start frozen");
  if (found.length > 0) {
    return { result: "contradicted", chainSays: `The mint has ${found.join("; and ")}.`, ...at };
  }
  if (m.freezeAuthority) {
    return {
      result: "partly",
      chainSays: `The mint has no permanent delegate, no transfer hook and accounts are not frozen by default. The freeze authority is still ${short(m.freezeAuthority)}, and that key can freeze wallets.`,
      ...at,
    };
  }
  return { result: "holds", chainSays: "The mint has no permanent delegate, no transfer hook, no freeze authority, and accounts are not frozen by default.", ...at };
}

export function checkImmutableProgram(_claim: Pick<Claim, "value">, f: Facts): Verdict {
  const p = f.program;
  if (!p) {
    return {
      result: "unchecked",
      chainSays: "The page does not give a program address, so there is no program account to read. Add the program address to check this claim.",
      account: null,
      accountLabel: null,
      rawValue: "",
    };
  }
  if (p.loader === "fixed") {
    return { result: "holds", chainSays: "The program was deployed with a loader that has no upgrades. Its code cannot change.", account: p.address, accountLabel: "Program account", rawValue: "owner: BPF loader without upgrades" };
  }
  if (p.loader !== "upgradeable" || !p.programData) {
    return { result: "unchecked", chainSays: "The program uses a loader this check does not read yet.", account: p.address, accountLabel: "Program account", rawValue: `loader: ${p.loader}` };
  }
  const raw = `upgradeAuthority: ${p.upgradeAuthority ?? "null"}`;
  if (p.upgradeAuthority) {
    return {
      result: "contradicted",
      chainSays: `The program's upgrade authority is ${short(p.upgradeAuthority)}. That key can replace the program's code.`,
      account: p.programData,
      accountLabel: "Program data account",
      rawValue: raw,
    };
  }
  return { result: "holds", chainSays: "The program has no upgrade authority. Its code cannot change.", account: p.programData, accountLabel: "Program data account", rawValue: raw };
}

export function checkMetadataLocked(_claim: Pick<Claim, "value">, f: Facts): Verdict {
  const m = f.mint;
  if (!m) return noMint();
  if (f.metaplex) {
    const at = { account: f.metaplex.address, accountLabel: "Metadata account", rawValue: `isMutable: ${f.metaplex.isMutable}, updateAuthority: ${f.metaplex.updateAuthority}` };
    return f.metaplex.isMutable
      ? { result: "contradicted", chainSays: `The metadata is marked mutable. ${short(f.metaplex.updateAuthority)} can change the token's name, symbol and image.`, ...at }
      : { result: "holds", chainSays: "The metadata is marked immutable. The token's name, symbol and image cannot change.", ...at };
  }
  if (m.tokenMetadata) {
    const at = { account: m.address, accountLabel: "Mint account", rawValue: `metadata updateAuthority: ${m.tokenMetadata.updateAuthority ?? "null"}` };
    return m.tokenMetadata.updateAuthority
      ? { result: "contradicted", chainSays: `The metadata update authority is ${short(m.tokenMetadata.updateAuthority)}. That key can change the token's name, symbol and image.`, ...at }
      : { result: "holds", chainSays: "The metadata has no update authority. The token's name, symbol and image cannot change.", ...at };
  }
  return { result: "unchecked", chainSays: "No metadata account was found for this token.", account: m.address, accountLabel: "Mint account", rawValue: "metadata: not found" };
}

export const CHECKS: Record<ClaimType, (claim: Pick<Claim, "value">, f: Facts) => Verdict> = {
  mint_renounced: checkMintRenounced,
  freeze_revoked: checkFreezeRevoked,
  total_supply: checkTotalSupply,
  zero_tax: checkZeroTax,
  no_backdoors: checkNoBackdoors,
  immutable_program: checkImmutableProgram,
  metadata_locked: checkMetadataLocked,
};
