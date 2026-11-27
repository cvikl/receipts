import { chunkDocument, documentHash, type SourceDocument } from "./documents";
import { sha256Hex } from "./hash";
import { merkleRoot } from "./merkle";
import { buildLeaves, RECEIPT_FORMAT, type Receipt } from "./receipt";

export type SourceStatus = "valid" | "tampered" | "missing";

export type SourceCheck = {
  n: number;
  docId: string;
  chunkIndex: number;
  status: SourceStatus;
  expectedHash: string;
  actualHash?: string;
  /** Where the original passage now sits, if it moved inside the document. */
  foundAtIndex?: number;
  text?: string;
};

export type DocumentCheck = {
  docId: string;
  title: string;
  status: SourceStatus;
  expectedHash: string;
  actualHash?: string;
};

export type OffChainResult = {
  ok: boolean;
  formatOk: boolean;
  questionOk: boolean;
  answerOk: boolean;
  leavesOk: boolean;
  recomputedRoot: string;
  rootOk: boolean;
  sources: SourceCheck[];
  documents: DocumentCheck[];
  problems: string[];
};

/**
 * Re-derives everything from the raw texts: question, answer and every cited
 * chunk are re-hashed, the leaves are rebuilt and the root recomputed. Nothing
 * stored in the receipt's hash fields is trusted.
 */
export function verifyOffChain(receipt: Receipt, docs: SourceDocument[]): OffChainResult {
  const problems: string[] = [];
  const formatOk = receipt.format === RECEIPT_FORMAT;
  if (!formatOk) problems.push(`unknown receipt format ${receipt.format}`);

  const questionHash = sha256Hex(receipt.question);
  const answerHash = sha256Hex(receipt.answer);
  const questionOk = questionHash === receipt.questionHash;
  const answerOk = answerHash === receipt.answerHash;
  if (!questionOk) problems.push("question text does not match its hash");
  if (!answerOk) problems.push("answer text does not match its hash");

  const byId = new Map(docs.map((d) => [d.id, d]));

  const documents: DocumentCheck[] = receipt.documents.map((d) => {
    const doc = byId.get(d.docId);
    if (!doc) return { docId: d.docId, title: d.title, status: "missing", expectedHash: d.docHash };
    const actual = documentHash(doc);
    return {
      docId: d.docId,
      title: d.title,
      status: actual === d.docHash ? "valid" : "tampered",
      expectedHash: d.docHash,
      actualHash: actual,
    };
  });

  const sources: SourceCheck[] = receipt.sources.map((s) => {
    const doc = byId.get(s.docId);
    if (!doc) return { ...s, status: "missing", expectedHash: s.chunkHash };
    const chunks = chunkDocument(doc);
    const chunk = chunks[s.chunkIndex];
    const status: SourceStatus = chunk && chunk.hash === s.chunkHash ? "valid" : "tampered";
    const moved = status === "tampered" ? chunks.find((c) => c.hash === s.chunkHash) : undefined;
    return {
      n: s.n,
      docId: s.docId,
      chunkIndex: s.chunkIndex,
      status,
      expectedHash: s.chunkHash,
      actualHash: chunk?.hash,
      foundAtIndex: moved?.index,
      text: chunk?.text,
    };
  });

  for (const s of sources) {
    if (s.status === "missing") problems.push(`source [${s.n}] document ${s.docId} was not provided`);
    if (s.status === "tampered") problems.push(`source [${s.n}] ${s.docId} paragraph ${s.chunkIndex + 1} changed`);
  }
  for (const d of documents) {
    if (d.status === "tampered") problems.push(`document ${d.docId} differs from the version cited`);
  }

  // Rebuild leaves from recomputed values, not from the receipt's stored hashes.
  const rebuilt = buildLeaves({
    question: receipt.question,
    answer: receipt.answer,
    questionHash,
    answerHash,
    model: receipt.model,
    generation: receipt.generation,
    createdAt: receipt.createdAt,
    documents: receipt.documents.map((d, i) => ({ ...d, docHash: documents[i].actualHash ?? d.docHash })),
    sources: receipt.sources.map((s, i) => ({ ...s, chunkHash: sources[i].actualHash ?? "missing" })),
  });
  const recomputedRoot = merkleRoot(rebuilt.map((l) => l.hash));
  const storedLeaves = buildLeaves(receipt);
  const leavesOk =
    storedLeaves.length === receipt.leaves.length &&
    storedLeaves.every((l, i) => l.hash === receipt.leaves[i].hash && l.preimage === receipt.leaves[i].preimage);
  if (!leavesOk) problems.push("leaf list inside the receipt is inconsistent");
  const rootOk = recomputedRoot === receipt.root;
  if (!rootOk) problems.push("recomputed Merkle root differs from the receipt root");

  const ok = formatOk && questionOk && answerOk && leavesOk && rootOk && sources.every((s) => s.status === "valid");
  return { ok, formatOk, questionOk, answerOk, leavesOk, recomputedRoot, rootOk, sources, documents, problems };
}
