/**
 * Tamper benchmark. Builds receipts over the document sets with the offline
 * answerer, then checks two things with a seeded random generator, so every
 * run on every machine gives the same cases and the same counts:
 *
 *   1. every tampered copy (of a source, a document or the receipt) is rejected
 *   2. every harmless variation (line endings, unrelated documents) still passes
 *
 * "Anchored" here means the root is in the registry. On chain the registry is
 * the program: the account address is derived from the root, so a root that
 * was never anchored has no account. The benchmark models that as a set of
 * roots, which keeps it offline and repeatable.
 */
import { answerOffline } from "./answer";
import { chunkDocument, type SourceDocument } from "./documents";
import { DOCUMENT_SETS, type DocumentSet } from "./docsets";
import { buildReceipt, checkSourceProof, sourceProof, type Receipt } from "./receipt";
import { verifyOffChain } from "./verify";

export const BENCH_SEED = 20261128;
export const BENCH_CREATED_AT = "2026-11-28T12:00:00.000Z";

/** mulberry32: small seeded generator, the same sequence everywhere. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = () => number;
const pick = (r: Rand, n: number) => Math.floor(r() * n);

export type Verdict = "valid" | "rejected";

/** The same decision the verifier page makes: content must rebuild to a root that is anchored. */
export function decide(receipt: Receipt, docs: SourceDocument[], registry: Set<string>): Verdict {
  const off = verifyOffChain(receipt, docs);
  return off.ok && registry.has(off.recomputedRoot) ? "valid" : "rejected";
}

/** Replaces paragraph `index` of a document through `edit`; returns null when the edit changes nothing. */
function editParagraph(doc: SourceDocument, index: number, edit: (text: string) => string | null): SourceDocument | null {
  const chunks = chunkDocument(doc);
  const target = chunks[index];
  if (!target) return null;
  const next = edit(target.text);
  if (next === null || next === target.text) return null;
  const paragraphs = chunks.map((c) => (c.index === index ? next : c.text)).filter((p) => p.length > 0);
  return { ...doc, text: paragraphs.join("\n\n") };
}

function replaceAt(text: string, i: number, len: number, by: string): string {
  return text.slice(0, i) + by + text.slice(i + len);
}

const HOMOGLYPHS: Record<string, string> = { a: "а", e: "е", o: "о", c: "с", p: "р" };

/** Edits made to one cited paragraph. Each returns null when it does not apply to the text. */
export const SOURCE_EDITS: Record<string, (text: string, r: Rand) => string | null> = {
  "one letter changed": (t, r) => {
    const spots = [...t.matchAll(/[a-z]/g)].map((m) => m.index!);
    if (!spots.length) return null;
    const i = spots[pick(r, spots.length)];
    return replaceAt(t, i, 1, t[i] === "x" ? "y" : "x");
  },
  "one digit changed": (t, r) => {
    const spots = [...t.matchAll(/[0-9]/g)].map((m) => m.index!);
    if (!spots.length) return null;
    const i = spots[pick(r, spots.length)];
    return replaceAt(t, i, 1, String((Number(t[i]) + 1 + pick(r, 8)) % 10));
  },
  "one word removed": (t, r) => {
    const words = [...t.matchAll(/ [A-Za-z]+/g)];
    if (!words.length) return null;
    const m = words[pick(r, words.length)];
    return replaceAt(t, m.index!, m[0].length, "");
  },
  "\"not\" inserted": (t) => {
    const m = /\b(shall|may|will|must|is|are)\b/.exec(t);
    return m ? replaceAt(t, m.index + m[0].length, 0, " not") : null;
  },
  "look-alike letter (Cyrillic)": (t, r) => {
    const spots = [...t.matchAll(/[aeocp]/g)].map((m) => m.index!);
    if (!spots.length) return null;
    const i = spots[pick(r, spots.length)];
    return replaceAt(t, i, 1, HOMOGLYPHS[t[i]]);
  },
  "invisible character inserted": (t, r) => {
    const i = 1 + pick(r, Math.max(1, t.length - 2));
    return replaceAt(t, i, 0, "​");
  },
  "sentence appended": (t) => `${t} Unless agreed otherwise.`,
};

export type Case = { group: "tampered" | "harmless"; kind: string; expected: Verdict; got: Verdict; set: string; question: string };

export type BenchResult = {
  seed: number;
  rounds: number;
  sets: { id: string; name: string; kind: string; documents: number; paragraphs: number; questions: number }[];
  receipts: number;
  citedSources: number;
  tampered: { total: number; rejected: number; falsePasses: number };
  harmless: { total: number; valid: number; falseAlarms: number };
  proofs: { total: number; verified: number; forgedRejected: number };
  byKind: { group: "tampered" | "harmless"; kind: string; total: number; correct: number }[];
  failures: Case[];
};

function swapDoc(docs: SourceDocument[], changed: SourceDocument): SourceDocument[] {
  return docs.map((d) => (d.id === changed.id ? changed : d));
}

export function runBench(seed = BENCH_SEED, rounds = 3, sets: DocumentSet[] = DOCUMENT_SETS): BenchResult {
  const r = rng(seed);
  const cases: Case[] = [];
  const registry = new Set<string>();
  const built: { set: DocumentSet; question: string; receipt: Receipt }[] = [];

  for (const set of sets) {
    for (const question of set.questions) {
      const a = answerOffline(question, set.documents);
      if (a.citations.length === 0) continue;
      const receipt = buildReceipt({
        question,
        answer: a.answer,
        model: a.model,
        generation: a.generation,
        createdAt: BENCH_CREATED_AT,
        documents: set.documents,
        citations: a.citations,
      });
      registry.add(receipt.root);
      built.push({ set, question, receipt });
    }
  }

  let proofsTotal = 0;
  let proofsVerified = 0;
  let forgedRejected = 0;

  for (const { set, question, receipt } of built) {
    const docs = set.documents;
    const add = (group: Case["group"], kind: string, rc: Receipt, ds: SourceDocument[]) => {
      const expected: Verdict = group === "tampered" ? "rejected" : "valid";
      cases.push({ group, kind, expected, got: decide(rc, ds, registry), set: set.id, question });
    };

    // Harmless variations: the verdict must stay "valid".
    add("harmless", "untouched", receipt, docs);
    add("harmless", "Windows line endings", receipt, docs.map((d) => ({ ...d, text: d.text.replace(/\n/g, "\r\n") })));
    add("harmless", "documents in another order", receipt, [...docs].reverse());
    add("harmless", "unrelated document added", receipt, [...docs, { id: "extra-note", title: "Extra", text: "This note is not cited by anything." }]);
    const uncitedDoc = docs.find((d) => !receipt.documents.some((c) => c.docId === d.id));
    if (uncitedDoc) add("harmless", "a document that was not cited is edited", receipt, swapDoc(docs, { ...uncitedDoc, text: `${uncitedDoc.text}\n\nAdded later.` }));
    add("harmless", "document title changed", receipt, docs.map((d) => ({ ...d, title: `${d.title} (copy)` })));

    for (let round = 0; round < rounds; round++) {
      for (const s of receipt.sources) {
        const doc = docs.find((d) => d.id === s.docId)!;
        // Edits inside the cited paragraph.
        for (const [kind, edit] of Object.entries(SOURCE_EDITS)) {
          const changed = editParagraph(doc, s.chunkIndex, (t) => edit(t, r));
          if (changed) add("tampered", kind, receipt, swapDoc(docs, changed));
        }
        // The cited paragraph is replaced by another paragraph of the same document, or removed.
        const chunks = chunkDocument(doc);
        if (chunks.length > 1) {
          const other = chunks[(s.chunkIndex + 1 + pick(r, chunks.length - 1)) % chunks.length];
          const swapped = editParagraph(doc, s.chunkIndex, () => other.text);
          if (swapped) add("tampered", "paragraph replaced by another", receipt, swapDoc(docs, swapped));
          const removed = editParagraph(doc, s.chunkIndex, () => "");
          if (removed) add("tampered", "cited paragraph removed", receipt, swapDoc(docs, removed));
          // A paragraph that was not cited, in a document that was: the document leaf catches it.
          const citedHere = new Set(receipt.sources.filter((x) => x.docId === doc.id).map((x) => x.chunkIndex));
          const others = chunks.filter((c) => !citedHere.has(c.index));
          if (others.length) {
            const o = others[pick(r, others.length)];
            const edited = editParagraph(doc, o.index, (t) => SOURCE_EDITS["one letter changed"](t, r));
            if (edited) add("tampered", "edit elsewhere in a cited document", receipt, swapDoc(docs, edited));
          }
        }
        // A forger edits the source and rebuilds a receipt that is consistent with the edit.
        // Its own hashes all match; only the registry shows that this root was never anchored.
        const forgedDoc = editParagraph(doc, s.chunkIndex, (t) => SOURCE_EDITS["one digit changed"](t, r) ?? SOURCE_EDITS["one letter changed"](t, r));
        if (forgedDoc) {
          const forgedDocs = swapDoc(docs, forgedDoc);
          const forged = buildReceipt({
            question: receipt.question,
            answer: receipt.answer,
            model: receipt.model,
            generation: receipt.generation,
            createdAt: receipt.createdAt,
            documents: forgedDocs,
            citations: receipt.sources.map((x) => ({ n: x.n, docId: x.docId, chunkIndex: x.chunkIndex })),
          });
          add("tampered", "forged receipt rebuilt around an edited source", { ...forged, anchor: receipt.anchor }, forgedDocs);
        }
      }

      // Edits to the receipt itself, documents untouched.
      const flip = (text: string) => SOURCE_EDITS["one letter changed"](text, r) ?? `${text}x`;
      add("tampered", "answer text edited", { ...receipt, answer: flip(receipt.answer) }, docs);
      add("tampered", "question text edited", { ...receipt, question: flip(receipt.question) }, docs);
      add("tampered", "model name swapped", { ...receipt, model: "some-other-model" }, docs);
      add("tampered", "date changed", { ...receipt, createdAt: "2027-01-01T00:00:00.000Z" }, docs);
      const s0 = receipt.sources[pick(r, receipt.sources.length)];
      const d0 = docs.find((d) => d.id === s0.docId)!;
      const n0 = chunkDocument(d0).length;
      if (n0 > 1) {
        const repointed = receipt.sources.map((x) => (x === s0 ? { ...x, chunkIndex: (x.chunkIndex + 1) % n0 } : x));
        add("tampered", "citation pointed at another paragraph", { ...receipt, sources: repointed }, docs);
      }
    }

    // Inclusion proofs: each cited source proves its place in the root; a proof for edited text does not.
    for (const s of receipt.sources) {
      const p = sourceProof(receipt, s.n);
      proofsTotal += 1;
      if (checkSourceProof(p)) proofsVerified += 1;
      const forgedLeaf = { ...p.leaf, preimage: p.leaf.preimage.replace(/.$/, (c) => (c === "0" ? "1" : "0")) };
      if (!checkSourceProof({ ...p, leaf: forgedLeaf })) forgedRejected += 1;
    }
  }

  const tampered = cases.filter((c) => c.group === "tampered");
  const harmless = cases.filter((c) => c.group === "harmless");
  const kinds = new Map<string, { group: Case["group"]; kind: string; total: number; correct: number }>();
  for (const c of cases) {
    const key = `${c.group}|${c.kind}`;
    const row = kinds.get(key) ?? { group: c.group, kind: c.kind, total: 0, correct: 0 };
    row.total += 1;
    if (c.got === c.expected) row.correct += 1;
    kinds.set(key, row);
  }
  return {
    seed,
    rounds,
    sets: sets.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      documents: s.documents.length,
      paragraphs: s.documents.reduce((n, d) => n + chunkDocument(d).length, 0),
      questions: s.questions.length,
    })),
    receipts: built.length,
    citedSources: built.reduce((n, b) => n + b.receipt.sources.length, 0),
    tampered: { total: tampered.length, rejected: tampered.filter((c) => c.got === "rejected").length, falsePasses: tampered.filter((c) => c.got === "valid").length },
    harmless: { total: harmless.length, valid: harmless.filter((c) => c.got === "valid").length, falseAlarms: harmless.filter((c) => c.got === "rejected").length },
    proofs: { total: proofsTotal, verified: proofsVerified, forgedRejected },
    byKind: [...kinds.values()],
    failures: cases.filter((c) => c.got !== c.expected),
  };
}
