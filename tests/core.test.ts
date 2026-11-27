import { describe, expect, it } from "vitest";

import { answerOffline, renumberCitations } from "@/lib/answer";
import { chunkDocument, slugify, type SourceDocument } from "@/lib/documents";
import { sha256Hex, normalizeText } from "@/lib/hash";
import { hashLeaf, hashNode, merkleProof, merkleRoot, verifyProof } from "@/lib/merkle";
import { buildReceipt, checkSourceProof, sourceProof } from "@/lib/receipt";
import { SAMPLE_DOCUMENTS } from "@/lib/samples";
import { decodeReceiptAccount, discriminator, encodeAnchorReceiptArgs, memoText } from "@/lib/solana";
import { verifyOffChain } from "@/lib/verify";

const clone = (docs: SourceDocument[]) => docs.map((d) => ({ ...d }));

function demoReceipt() {
  const question = "What notice period applies to termination for convenience?";
  const a = answerOffline(question, SAMPLE_DOCUMENTS);
  return buildReceipt({
    question,
    answer: a.answer,
    model: a.model,
    generation: a.generation,
    createdAt: "2026-11-28T00:00:00.000Z",
    documents: SAMPLE_DOCUMENTS,
    citations: a.citations,
  });
}

describe("hashing", () => {
  it("matches the SHA-256 test vector", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("normalises line endings and Unicode form only", () => {
    expect(sha256Hex("a\r\nb")).toBe(sha256Hex("a\nb"));
    expect(sha256Hex("café")).toBe(sha256Hex("café"));
    expect(sha256Hex("60 days")).not.toBe(sha256Hex("90 days"));
    expect(normalizeText("x\ry")).toBe("x\ny");
  });
});

describe("merkle", () => {
  const leaves = ["a", "b", "c", "d", "e"].map(hashLeaf);

  it("separates leaf and node domains", () => {
    expect(hashLeaf("x")).not.toBe(sha256Hex("x"));
    expect(merkleRoot([leaves[0]])).toBe(leaves[0]);
    expect(merkleRoot(leaves.slice(0, 2))).toBe(hashNode(leaves[0], leaves[1]));
  });

  it("carries an odd node up unchanged", () => {
    const root = merkleRoot(leaves.slice(0, 3));
    expect(root).toBe(hashNode(hashNode(leaves[0], leaves[1]), leaves[2]));
  });

  it("produces proofs that verify for every leaf and every tree size", () => {
    for (let size = 1; size <= 9; size++) {
      const ls = Array.from({ length: size }, (_, i) => hashLeaf(`leaf-${i}`));
      const root = merkleRoot(ls);
      ls.forEach((leaf, i) => {
        expect(verifyProof(leaf, merkleProof(ls, i), root)).toBe(true);
        expect(verifyProof(hashLeaf("forged"), merkleProof(ls, i), root)).toBe(size === 0);
      });
    }
  });

  it("rejects empty trees", () => {
    expect(() => merkleRoot([])).toThrow();
  });
});

describe("documents", () => {
  it("chunks by paragraph deterministically", () => {
    const chunks = chunkDocument(SAMPLE_DOCUMENTS[0]);
    expect(chunks.length).toBe(8);
    expect(chunks[4].text.startsWith("4. Termination for convenience")).toBe(true);
    expect(chunkDocument(SAMPLE_DOCUMENTS[0]).map((c) => c.hash)).toEqual(chunks.map((c) => c.hash));
  });
  it("slugifies titles", () => {
    expect(slugify("Amendment No. 1 / Fees")).toBe("amendment-no-1-fees");
    expect(slugify("Čas in škoda")).toBe("cas-in-skoda");
  });
});

describe("offline answerer", () => {
  it("cites the amendment and the original clause for the notice question", () => {
    const a = answerOffline("What notice period applies to termination for convenience?", SAMPLE_DOCUMENTS);
    const cited = a.citations.map((c) => `${c.docId}#${c.chunkIndex}`);
    expect(cited).toContain("amendment-1#2");
    expect(cited).toContain("msa-halden-marlow#4");
    expect(a.answer).toContain("90 days");
    expect(a.answer).toMatch(/\[1\]/);
  });
  it("answers the breach question from the DPA", () => {
    const a = answerOffline("How quickly must a personal data breach be notified?", SAMPLE_DOCUMENTS);
    expect(a.citations[0].docId).toBe("dpa-halden-marlow");
    expect(a.answer).toContain("48 hours");
  });
  it("returns no citations when nothing matches", () => {
    expect(answerOffline("zebra quantum", SAMPLE_DOCUMENTS).citations).toEqual([]);
  });
  it("renumbers model citation markers and drops unknown ones", () => {
    const ctx = chunkDocument(SAMPLE_DOCUMENTS[1]);
    const r = renumberCitations("Ninety days [S3]. Fee changed [S4]. Again [S3]. Bad [S99].", ctx);
    expect(r.answer).toBe("Ninety days [1]. Fee changed [2]. Again [1]. Bad .");
    expect(r.citations).toEqual([
      { n: 1, docId: "amendment-1", chunkIndex: 2 },
      { n: 2, docId: "amendment-1", chunkIndex: 3 },
    ]);
  });
});

describe("receipt and verification", () => {
  it("builds a receipt whose root verifies against the untouched documents", () => {
    const r = demoReceipt();
    expect(r.root).toMatch(/^[0-9a-f]{64}$/);
    expect(r.leaves.length).toBe(3 + r.documents.length + r.sources.length);
    const v = verifyOffChain(r, SAMPLE_DOCUMENTS);
    expect(v.problems).toEqual([]);
    expect(v.ok).toBe(true);
    expect(v.recomputedRoot).toBe(r.root);
  });

  it("is deterministic", () => {
    expect(demoReceipt().root).toBe(demoReceipt().root);
  });

  it("flags a tampered cited passage", () => {
    const r = demoReceipt();
    const docs = clone(SAMPLE_DOCUMENTS);
    docs[1].text = docs[1].text.replace("90 days", "30 days");
    const v = verifyOffChain(r, docs);
    expect(v.ok).toBe(false);
    expect(v.rootOk).toBe(false);
    const bad = v.sources.find((s) => s.docId === "amendment-1");
    expect(bad?.status).toBe("tampered");
    expect(v.sources.filter((s) => s.status === "valid").length).toBe(r.sources.length - 1);
  });

  it("flags a document edited outside the cited passage, but keeps the passage valid", () => {
    const r = demoReceipt();
    const docs = clone(SAMPLE_DOCUMENTS);
    docs[1].text = docs[1].text.replace("EUR 19,900", "EUR 9,900");
    const v = verifyOffChain(r, docs);
    expect(v.ok).toBe(false);
    expect(v.sources.every((s) => s.status === "valid")).toBe(true);
    expect(v.documents.find((d) => d.docId === "amendment-1")?.status).toBe("tampered");
  });

  it("detects a moved paragraph", () => {
    const r = demoReceipt();
    const docs = clone(SAMPLE_DOCUMENTS);
    docs[0].text = docs[0].text.replace("1. Services.", "0. Preamble added later.\n\n1. Services.");
    const v = verifyOffChain(r, docs);
    const moved = v.sources.find((s) => s.docId === "msa-halden-marlow");
    expect(moved?.status).toBe("tampered");
    expect(moved?.foundAtIndex).toBe(5);
  });

  it("flags an edited answer even when the hash fields are left alone", () => {
    const r = demoReceipt();
    const v = verifyOffChain({ ...r, answer: r.answer.replace("90", "120") }, SAMPLE_DOCUMENTS);
    expect(v.answerOk).toBe(false);
    expect(v.ok).toBe(false);
  });

  it("flags a forged hash field", () => {
    const r = demoReceipt();
    const forged = { ...r, sources: r.sources.map((s, i) => (i === 0 ? { ...s, chunkHash: "0".repeat(64) } : s)) };
    const v = verifyOffChain(forged, SAMPLE_DOCUMENTS);
    expect(v.ok).toBe(false);
  });

  it("reports missing documents", () => {
    const r = demoReceipt();
    const v = verifyOffChain(r, SAMPLE_DOCUMENTS.slice(2));
    expect(v.sources.some((s) => s.status === "missing")).toBe(true);
    expect(v.ok).toBe(false);
  });

  it("gives a selective-disclosure proof per source", () => {
    const r = demoReceipt();
    for (const s of r.sources) expect(checkSourceProof(sourceProof(r, s.n))).toBe(true);
    const p = sourceProof(r, 1);
    expect(checkSourceProof({ ...p, leaf: { ...p.leaf, preimage: p.leaf.preimage.replace(/.$/, "0") } })).toBe(false);
  });

  it("rejects receipts that cite nothing or unknown chunks", () => {
    const base = { question: "q", answer: "a", model: "m", generation: "llm" as const, createdAt: "t", documents: SAMPLE_DOCUMENTS };
    expect(() => buildReceipt({ ...base, citations: [] })).toThrow();
    expect(() => buildReceipt({ ...base, citations: [{ n: 1, docId: "amendment-1", chunkIndex: 99 }] })).toThrow();
  });
});

describe("solana encoding", () => {
  it("uses Anchor discriminators", () => {
    expect(discriminator("global:anchor_receipt").length).toBe(8);
  });

  it("encodes instruction args in Borsh order", () => {
    const r = demoReceipt();
    const data = encodeAnchorReceiptArgs(r);
    const modelLen = new TextEncoder().encode(r.model).length;
    expect(data.length).toBe(8 + 32 * 3 + 4 + modelLen + 2 + 2);
    expect(Buffer.from(data.slice(8, 40)).toString("hex")).toBe(r.root);
  });

  it("decodes a Receipt account laid out like the program", () => {
    const r = demoReceipt();
    const model = new TextEncoder().encode(r.model);
    const buf = new Uint8Array(8 + 1 + 32 * 4 + 4 + model.length + 2 + 2 + 8 + 8 + 8 + 1);
    const view = new DataView(buf.buffer);
    let o = 0;
    buf.set(discriminator("account:Receipt"), o);
    o += 8;
    buf[o++] = 1;
    o += 32; // authority = all zeros (system program id)
    buf.set(Buffer.from(r.root, "hex"), o);
    o += 32;
    buf.set(Buffer.from(r.answerHash, "hex"), o);
    o += 32;
    buf.set(Buffer.from(r.questionHash, "hex"), o);
    o += 32;
    view.setUint32(o, model.length, true);
    o += 4;
    buf.set(model, o);
    o += model.length;
    view.setUint16(o, r.leaves.length, true);
    o += 2;
    view.setUint16(o, r.sources.length, true);
    o += 2;
    view.setBigInt64(o, 1764288000n, true);
    o += 8;
    view.setBigUint64(o, 42n, true);
    o += 8;
    view.setBigInt64(o, 0n, true);
    o += 8;
    buf[o] = 254;
    const acc = decodeReceiptAccount(buf);
    expect(acc.root).toBe(r.root);
    expect(acc.modelId).toBe(r.model);
    expect(acc.leafCount).toBe(r.leaves.length);
    expect(acc.slot).toBe(42);
    expect(acc.bump).toBe(254);
  });

  it("writes a memo that names the root", () => {
    const r = demoReceipt();
    expect(memoText(r)).toContain(`root=${r.root}`);
  });
});
