// The account decoders and the seven checks, run on REAL mainnet account bytes (tests/fixtures).
// The mint decoder is compared with an independent one, @solana/spl-token.
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import { getTransferFeeConfig, getPermanentDelegate, unpackMint, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { describe, expect, it } from "vitest";

import { applyProgramData, decodeMetaplex, decodeMint, decodeProgram, isMintAccount, metaplexAddress } from "@/lib/chain/accounts";
import { CHECKS, checkImmutableProgram, checkMintRenounced, checkNoBackdoors, checkTotalSupply, checkZeroTax, parseSupply, type Facts } from "@/lib/chain/checks";
import { CLAIM_TYPES } from "@/lib/claims/types";

type Fixture = { address: string; owner: string; executable: boolean; data_base64?: string; data?: string };
function load(name: string) {
  const f = JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as Fixture & Record<string, unknown>;
  const b64 = (f.data_base64 || f.data || (f as Record<string, unknown>).dataBase64) as string;
  return { ...f, bytes: Buffer.from(b64, "base64") };
}
const mint = (name: string, epoch = 2000) => {
  const f = load(name);
  return decodeMint(f.address, f.owner, f.bytes, epoch);
};
const facts = (over: Partial<Facts>): Facts => ({ mint: null, metaplex: null, program: null, ...over });

describe("mint decoder on real mainnet accounts", () => {
  it("BONK: classic mint, both authorities empty", () => {
    const m = mint("bonk_mint");
    expect(m.tokenProgram).toBe("token");
    expect(m.mintAuthority).toBeNull();
    expect(m.freezeAuthority).toBeNull();
    expect(m.decimals).toBe(5);
    expect(m.supply > 0n).toBe(true);
  });

  it("agrees with @solana/spl-token on every mint fixture", () => {
    for (const name of ["bonk_mint", "bern_mint", "pyusd_mint"]) {
      const f = load(name);
      const programId = f.owner === TOKEN_2022_PROGRAM_ID.toBase58() ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
      const theirs = unpackMint(new PublicKey(f.address), { data: f.bytes, owner: programId, executable: false, lamports: 1 }, programId);
      const ours = mint(name);
      expect(ours.supply).toBe(theirs.supply);
      expect(ours.decimals).toBe(theirs.decimals);
      expect(ours.mintAuthority).toBe(theirs.mintAuthority?.toBase58() ?? null);
      expect(ours.freezeAuthority).toBe(theirs.freezeAuthority?.toBase58() ?? null);
      const fee = getTransferFeeConfig(theirs);
      expect(ours.transferFee?.newerBps).toBe(fee?.newerTransferFee.transferFeeBasisPoints);
      expect(ours.transferFee?.olderBps).toBe(fee?.olderTransferFee.transferFeeBasisPoints);
      const delegate = getPermanentDelegate(theirs)?.delegate;
      const theirDelegate = delegate && !delegate.equals(PublicKey.default) ? delegate.toBase58() : null;
      expect(ours.permanentDelegate ?? null).toBe(theirDelegate);
    }
  });

  it("BERN: a Token-2022 mint with a transfer fee above zero", () => {
    const m = mint("bern_mint");
    expect(m.tokenProgram).toBe("token-2022");
    expect(m.transferFee!.bps).toBeGreaterThan(0);
    expect(checkZeroTax({}, facts({ mint: m })).result).toBe("contradicted");
    expect(checkZeroTax({}, facts({ mint: m })).rawValue).toContain("transferFeeBasisPoints");
  });

  it("the fee in force depends on the epoch", () => {
    const f = load("bern_mint");
    const late = decodeMint(f.address, f.owner, f.bytes, 5000).transferFee!;
    const early = decodeMint(f.address, f.owner, f.bytes, late.newerEpoch - 1).transferFee!;
    expect(late.bps).toBe(late.newerBps);
    expect(early.bps).toBe(early.olderBps);
  });

  it("PYUSD: permanent delegate, fee extension at zero, authorities kept", () => {
    const m = mint("pyusd_mint");
    expect(m.permanentDelegate).toBeTruthy();
    expect(m.transferFee!.bps).toBe(0);
    expect(checkNoBackdoors({}, facts({ mint: m })).result).toBe("contradicted");
    expect(checkMintRenounced({}, facts({ mint: m })).result).toBe("contradicted");
    expect(checkZeroTax({}, facts({ mint: m })).result).toBe("partly"); // 0% now, a key can raise it
    expect(m.tokenMetadata?.symbol).toBe("PYUSD");
  });

  it("refuses an account that is not a mint", () => {
    const meta = load("bonk_metadata");
    expect(isMintAccount(meta.owner, meta.bytes)).toBe(false);
    expect(() => decodeMint(meta.address, meta.owner, meta.bytes, 0)).toThrow();
  });
});

describe("metadata and program decoders on real mainnet accounts", () => {
  it("BONK metadata sits at the derived address and names the mint", () => {
    const meta = load("bonk_metadata");
    const bonk = load("bonk_mint");
    expect(metaplexAddress(bonk.address)).toBe(meta.address);
    const d = decodeMetaplex(meta.address, meta.owner, meta.bytes)!;
    expect(d.mint).toBe(bonk.address);
    expect(d.symbol.toLowerCase()).toBe("bonk");
    expect(typeof d.isMutable).toBe("boolean");
  });

  it("Jupiter: upgradeable, with an upgrade authority", () => {
    const p = load("jupiter_program");
    const pd = load("jupiter_programdata");
    const program = applyProgramData(decodeProgram(p.address, p.owner, true, p.bytes)!, pd.owner, pd.bytes);
    expect(program.loader).toBe("upgradeable");
    expect(program.programData).toBe(pd.address);
    expect(program.upgradeAuthority).toBeTruthy();
    expect(checkImmutableProgram({}, facts({ program })).result).toBe("contradicted");
  });

  it("Squads v3: upgradeable loader, authority removed", () => {
    const p = load("squads_v3_program");
    const pd = load("squads_v3_programdata");
    const program = applyProgramData(decodeProgram(p.address, p.owner, true, p.bytes)!, pd.owner, pd.bytes);
    expect(program.upgradeAuthority).toBeNull();
    expect(checkImmutableProgram({}, facts({ program })).result).toBe("holds");
  });

  it("a legacy-loader program cannot be upgraded", () => {
    const p = load("ata_program");
    const program = decodeProgram(p.address, p.owner, true, p.bytes)!;
    expect(program.loader).toBe("fixed");
    expect(checkImmutableProgram({}, facts({ program })).result).toBe("holds");
  });

  it("no program address means the claim cannot be checked", () => {
    expect(checkImmutableProgram({}, facts({})).result).toBe("unchecked");
  });
});

describe("the checks", () => {
  const bonk = mint("bonk_mint");

  it("there is one check per claim type, and each names the account and the raw value", () => {
    for (const type of CLAIM_TYPES) {
      const v = CHECKS[type]({ value: "1 billion" }, facts({ mint: bonk }));
      expect(["holds", "contradicted", "partly", "unchecked"]).toContain(v.result);
      expect(v.chainSays.length).toBeGreaterThan(10);
      if (v.account) expect(v.rawValue.length).toBeGreaterThan(0);
    }
  });

  it("mint renounced holds on BONK; 'all authorities' is only partly true when one is kept", () => {
    expect(checkMintRenounced({}, facts({ mint: bonk })).result).toBe("holds");
    const kept = { ...bonk, freezeAuthority: "9AhKqLR67hwapvG8SA2JFXaCshXc9nALJjpKaHZrsbkw" };
    expect(checkMintRenounced({ value: "all" }, facts({ mint: kept })).result).toBe("partly");
    expect(checkMintRenounced({}, facts({ mint: kept })).result).toBe("holds");
  });

  it("supply figures are parsed the way pages write them", () => {
    expect(parseSupply("1 billion")).toBe(1_000_000_000n);
    expect(parseSupply("1,000,000,000")).toBe(1_000_000_000n);
    expect(parseSupply("1B")).toBe(1_000_000_000n);
    expect(parseSupply("420.69 million")).toBe(420_690_000n);
    expect(parseSupply("100 M")).toBe(100_000_000n);
    expect(parseSupply("no number")).toBeNull();
  });

  it("total supply: equal holds, burned is partly, larger than claimed is contradicted", () => {
    const m = { ...bonk, supply: 1_000_000_000n * 10n ** 5n };
    expect(checkTotalSupply({ value: "1 billion" }, facts({ mint: m })).result).toBe("holds");
    expect(checkTotalSupply({ value: "2 billion" }, facts({ mint: m })).result).toBe("partly");
    expect(checkTotalSupply({ value: "500 million" }, facts({ mint: m })).result).toBe("contradicted");
    expect(checkTotalSupply({}, facts({ mint: m })).result).toBe("unchecked");
  });

  it("no token found means nothing is marked as holding", () => {
    for (const type of CLAIM_TYPES) {
      if (type === "immutable_program") continue;
      expect(CHECKS[type]({}, facts({})).result).toBe("unchecked");
    }
  });
});
