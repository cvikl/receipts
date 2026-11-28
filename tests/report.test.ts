// The report: settled rows, the Merkle root, the registry record, and the words the UI may use.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { Keypair, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";

import { decodeMint } from "@/lib/chain/accounts";
import type { Claim } from "@/lib/claims/types";
import { anchorInstruction, decodeRecord, PROGRAM_ID, RECORD_KIND, recordAddress } from "@/lib/registry";
import { parseInput, settle } from "@/lib/report/build";
import { canonical, contentHash, recomputeRoot, reportLeaves, rootOf, subjectHash } from "@/lib/report/leaves";

const fixture = (name: string) => {
  const f = JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
  return decodeMint(f.address, f.owner, Buffer.from(f.dataBase64, "base64"), 2000);
};
const claim = (type: Claim["type"], quote: string, value?: string): Claim => ({ type, quote, start: 0, end: quote.length, sourceUrl: "https://example.org/", sourceKind: "website", value, spottedBy: "patterns" });

const bern = fixture("bern_mint");
const rows = settle([claim("zero_tax", "0% tax on every buy and sell."), claim("freeze_revoked", "Freeze authority revoked.")], { mint: bern, metaplex: null, program: null }, "mainnet", 475000000);
const head = { cluster: "mainnet" as const, slot: 475000000, status: "claims" as const, token: { mint: bern.address }, input: { url: "https://example.org/", mint: bern.address, program: null } };

describe("a settled report", () => {
  it("a real fee token that says 0% tax is contradicted, with account, raw value and slot", () => {
    const tax = rows[0];
    expect(tax.result).toBe("contradicted");
    expect(tax.resultLabel).toBe("Contradicted by the chain");
    expect(tax.account).toBe(bern.address);
    expect(tax.rawValue).toMatch(/transferFeeBasisPoints: \d+/);
    expect(tax.slot).toBe(475000000);
    expect(tax.explorerUrl).toContain(bern.address);
    expect(tax.quote).toBe("0% tax on every buy and sell.");
  });

  it("a promise on a page that does not name the token is never reported as contradicted", () => {
    const facts = { mint: bern, metaplex: null, program: null };
    const [loose] = settle([claim("zero_tax", "0% tax on every buy and sell.")], facts, "mainnet", 1, false);
    expect(loose.result).toBe("unchecked");
    expect(loose.resultLabel).toBe("Cannot be checked from public data");
    expect(loose.chainSays).toMatch(/does not name this token's address.*transfer fee/);
    expect(loose.rawValue).toMatch(/transferFeeBasisPoints/); // the chain value is still shown
    // The token's own on-chain description is always about this token.
    const own = { ...claim("zero_tax", "0% tax."), sourceKind: "token description" as const };
    expect(settle([own], facts, "mainnet", 1, false)[0].result).toBe("contradicted");
    // A promise that holds on this mint stays as it is.
    expect(settle([claim("freeze_revoked", "Freeze revoked.")], { ...facts, mint: { ...bern, freezeAuthority: null } }, "mainnet", 1, false)[0].result).toBe("holds");
  });

  it("a sentence that also mentions liquidity says that liquidity is not checked", () => {
    const [row] = settle([claim("zero_tax", "0/0 tax and locked liquidity.")], { mint: { ...bern, transferFee: undefined }, metaplex: null, program: null }, "mainnet", 1);
    expect(row.chainSays).toMatch(/also mentions liquidity, which Receipts does not check/);
  });

  it("one input box takes a link, a token address, or both", () => {
    expect(parseInput({ input: `https://example.org ${bern.address}` })).toEqual({ url: "https://example.org", mint: bern.address, program: null });
    expect(parseInput({ input: bern.address })).toEqual({ url: null, mint: bern.address, program: null });
    expect(parseInput({ input: "example.org/docs" }).url).toBe("example.org/docs");
    expect(parseInput({ input: "not-an-address" })).toEqual({ url: null, mint: null, program: null });
  });
});

describe("the Merkle root of a report", () => {
  const leaves = reportLeaves(head, rows);
  const root = rootOf(leaves);

  it("has one leaf for the report and one per row", () => {
    expect(leaves).toHaveLength(3);
    expect(leaves[0].kind).toBe("report");
    expect(JSON.parse(leaves[1].preimage)).toMatchObject({ claimType: "zero_tax", quote: "0% tax on every buy and sell.", account: bern.address, slot: 475000000 });
  });

  it("is the same every time for the same report", () => {
    expect(recomputeRoot({ ...head, token: { mint: bern.address } as never, claims: rows })).toBe(root);
    expect(canonical({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
  });

  it("changes when a quote, a result, a chain value or the slot is edited", () => {
    const edit = (patch: Partial<(typeof rows)[0]>) => rootOf(reportLeaves(head, [{ ...rows[0], ...patch }, rows[1]]));
    expect(edit({ quote: "1% tax on every buy and sell." })).not.toBe(root);
    expect(edit({ result: "holds" })).not.toBe(root);
    expect(edit({ rawValue: "transferFeeBasisPoints: 0" })).not.toBe(root);
    expect(edit({ slot: 475000001 })).not.toBe(root);
    expect(rootOf(reportLeaves({ ...head, token: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" } }, rows))).not.toBe(root);
  });

  it("the record address depends on the publisher and the root", () => {
    const a = Keypair.generate().publicKey;
    const b = Keypair.generate().publicKey;
    expect(recordAddress(a, root).equals(recordAddress(a, root))).toBe(true);
    expect(recordAddress(a, root).equals(recordAddress(b, root))).toBe(false);
    expect(recordAddress(a, root).equals(recordAddress(a, rootOf(reportLeaves(head, [rows[1]]))))).toBe(false);
  });

  it("the instruction carries the root and the counts, and a record decodes back", () => {
    const publisher = Keypair.generate().publicKey;
    const args = { root, contentHash: contentHash(leaves), subjectHash: subjectHash(head), leafCount: leaves.length, claimCount: rows.length };
    const ix = anchorInstruction(args, publisher);
    expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
    expect(ix.keys[1].pubkey.equals(recordAddress(publisher, root))).toBe(true);
    expect(Buffer.from(ix.data.subarray(8, 40)).toString("hex")).toBe(root);
    // Build the account the program would store and decode it.
    const kind = Buffer.from(RECORD_KIND);
    const disc = Buffer.from(require("node:crypto").createHash("sha256").update("account:Receipt").digest().subarray(0, 8));
    const tail = Buffer.alloc(4 + 8 + 8 + 8 + 1);
    tail.writeUInt16LE(3, 0);
    tail.writeUInt16LE(2, 2);
    tail.writeBigInt64LE(1795900000n, 4);
    tail.writeBigUInt64LE(527000000n, 12);
    const len = Buffer.alloc(4);
    len.writeUInt32LE(kind.length);
    const account = Buffer.concat([disc, Buffer.from([1]), publisher.toBuffer(), Buffer.from(root, "hex"), Buffer.from(args.contentHash, "hex"), Buffer.from(args.subjectHash, "hex"), len, kind, tail]);
    const rec = decodeRecord(account);
    expect(rec).toMatchObject({ publisher: publisher.toBase58(), root, kind: RECORD_KIND, leafCount: 3, claimCount: 2, slot: 527000000 });
    expect(() => decodeRecord(Buffer.alloc(200))).toThrow();
    expect(new PublicKey(rec.publisher).equals(publisher)).toBe(true);
  });
});

describe("words the product never uses", () => {
  // Bernard's rule: never "scam", "rug" or "safe" anywhere in the UI. Also never "fraud" or "false".
  const banned = /\b(scam\w*|rug\w*|safe|safu|fraud\w*)\b/i;
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx|ts)$/.test(name)) files.push(p);
    }
  };
  walk(path.resolve("src/app"));
  walk(path.resolve("src/components"));
  files.push(path.resolve("src/lib/chain/checks.ts"), path.resolve("src/lib/claims/types.ts"), path.resolve("src/lib/report/service.ts"), path.resolve("src/lib/report/build.ts"));

  it("no UI text, result text or agent text contains them", () => {
    for (const file of files) {
      // Only the words a reader or an agent can see: string literals and JSX text, not code.
      const source = readFileSync(file, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
      const text = (source.match(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|>[^<>{}]+</g) || []).join("\n");
      // "false" is a code word too, so it is only looked for inside quoted strings.
      const quoted = (source.match(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) || []).join("\n");
      const hit = text.match(banned) || quoted.match(/\bfalse\b/i);
      expect(hit ? `${path.relative(process.cwd(), file)}: "${hit[0]}"` : "").toBe("");
    }
  });
});
