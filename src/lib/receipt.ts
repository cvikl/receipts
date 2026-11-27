import { chunkDocument, documentHash, type Chunk, type SourceDocument } from "./documents";
import { sha256Hex } from "./hash";
import { hashLeaf, merkleProof, merkleRoot, verifyProof, type ProofStep } from "./merkle";

export const RECEIPT_FORMAT = "prov-receipt/1";

export type LeafKind = "question" | "answer" | "meta" | "document" | "source";

export type ReceiptLeaf = { kind: LeafKind; preimage: string; hash: string };

export type CitedSource = {
  /** Citation number as it appears in the answer text, e.g. [1]. */
  n: number;
  docId: string;
  chunkIndex: number;
  chunkHash: string;
};

export type CitedDocument = { docId: string; title: string; docHash: string };

export type AnchorInfo = {
  cluster: "devnet" | "localnet" | "testnet" | "mainnet-beta";
  rpcUrl?: string;
  mode: "program" | "memo";
  signature: string;
  authority: string;
  programId?: string;
  receiptAccount?: string;
  slot?: number;
  anchoredAt?: string;
};

export type Receipt = {
  format: typeof RECEIPT_FORMAT;
  question: string;
  answer: string;
  questionHash: string;
  answerHash: string;
  model: string;
  generation: "llm" | "offline-extractive";
  createdAt: string;
  documents: CitedDocument[];
  sources: CitedSource[];
  leaves: ReceiptLeaf[];
  root: string;
  anchor?: AnchorInfo;
};

export type ReceiptInput = {
  question: string;
  answer: string;
  model: string;
  generation: Receipt["generation"];
  createdAt: string;
  documents: SourceDocument[];
  citations: { n: number; docId: string; chunkIndex: number }[];
};

function check(field: string, value: string) {
  if (value.includes("|")) throw new Error(`${field} must not contain "|"`);
}

/** Leaf preimages. The order and wording are part of the format; do not change. */
export function buildLeaves(r: Omit<Receipt, "leaves" | "root" | "format" | "anchor">): ReceiptLeaf[] {
  check("model", r.model);
  check("createdAt", r.createdAt);
  const leaves: ReceiptLeaf[] = [];
  const push = (kind: LeafKind, preimage: string) => leaves.push({ kind, preimage, hash: hashLeaf(preimage) });
  push("question", `prov/v1/question|${r.questionHash}`);
  push("answer", `prov/v1/answer|${r.answerHash}`);
  push("meta", `prov/v1/meta|${r.model}|${r.generation}|${r.createdAt}`);
  for (const d of [...r.documents].sort((a, b) => a.docId.localeCompare(b.docId))) {
    push("document", `prov/v1/document|${d.docId}|${d.docHash}`);
  }
  for (const s of [...r.sources].sort((a, b) => a.n - b.n)) {
    push("source", `prov/v1/source|${s.n}|${s.docId}|${s.chunkIndex}|${s.chunkHash}`);
  }
  return leaves;
}

export function buildReceipt(input: ReceiptInput): Receipt {
  if (input.citations.length === 0) throw new Error("an answer needs at least one cited source");
  const byId = new Map(input.documents.map((d) => [d.id, d]));
  const chunkCache = new Map<string, Chunk[]>();
  const sources: CitedSource[] = [];
  const docIds = new Set<string>();
  for (const c of input.citations) {
    const doc = byId.get(c.docId);
    if (!doc) throw new Error(`cited document not found: ${c.docId}`);
    if (!chunkCache.has(doc.id)) chunkCache.set(doc.id, chunkDocument(doc));
    const chunk = chunkCache.get(doc.id)![c.chunkIndex];
    if (!chunk) throw new Error(`cited chunk not found: ${c.docId}#${c.chunkIndex}`);
    sources.push({ n: c.n, docId: doc.id, chunkIndex: c.chunkIndex, chunkHash: chunk.hash });
    docIds.add(doc.id);
  }
  const documents: CitedDocument[] = [...docIds].map((id) => {
    const d = byId.get(id)!;
    return { docId: d.id, title: d.title, docHash: documentHash(d) };
  });
  const base = {
    question: input.question,
    answer: input.answer,
    questionHash: sha256Hex(input.question),
    answerHash: sha256Hex(input.answer),
    model: input.model,
    generation: input.generation,
    createdAt: input.createdAt,
    documents,
    sources: sources.sort((a, b) => a.n - b.n),
  };
  const leaves = buildLeaves(base);
  return { format: RECEIPT_FORMAT, ...base, leaves, root: merkleRoot(leaves.map((l) => l.hash)) };
}

/** Inclusion proof for one cited source: proves it is in the root without showing the others. */
export function sourceProof(receipt: Receipt, n: number): { leaf: ReceiptLeaf; proof: ProofStep[]; root: string } {
  const hashes = receipt.leaves.map((l) => l.hash);
  const index = receipt.leaves.findIndex((l) => l.kind === "source" && l.preimage.startsWith(`prov/v1/source|${n}|`));
  if (index < 0) throw new Error(`no source [${n}] in receipt`);
  return { leaf: receipt.leaves[index], proof: merkleProof(hashes, index), root: receipt.root };
}

export function checkSourceProof(p: { leaf: ReceiptLeaf; proof: ProofStep[]; root: string }): boolean {
  return hashLeaf(p.leaf.preimage) === p.leaf.hash && verifyProof(p.leaf.hash, p.proof, p.root);
}
