import { isValidDocId, type SourceDocument } from "../documents";
import { isHex32 } from "../hash";
import { RECEIPT_FORMAT, type Receipt } from "../receipt";

export class BadRequest extends Error {}

export function parseDocuments(value: unknown): SourceDocument[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) throw new BadRequest("send 1 to 20 documents");
  const seen = new Set<string>();
  return value.map((d) => {
    const doc = d as Partial<SourceDocument>;
    if (typeof doc.id !== "string" || !isValidDocId(doc.id)) throw new BadRequest(`invalid document id ${String(doc.id)}`);
    if (seen.has(doc.id)) throw new BadRequest(`duplicate document id ${doc.id}`);
    seen.add(doc.id);
    if (typeof doc.title !== "string" || doc.title.length > 200) throw new BadRequest("document title missing or too long");
    if (typeof doc.text !== "string" || doc.text.length > 200_000) throw new BadRequest("document text missing or too long");
    return { id: doc.id, title: doc.title, text: doc.text };
  });
}

export function parseQuestion(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 1000) throw new BadRequest("question must be 1 to 1000 characters");
  return value.trim();
}

export function parseReceipt(value: unknown): Receipt {
  const r = value as Receipt;
  if (!r || r.format !== RECEIPT_FORMAT) throw new BadRequest("not a prov-receipt/1 receipt");
  if (!isHex32(r.root) || !isHex32(r.answerHash) || !isHex32(r.questionHash)) throw new BadRequest("receipt hashes malformed");
  if (!Array.isArray(r.leaves) || r.leaves.length === 0 || r.leaves.length > 200) throw new BadRequest("receipt leaves malformed");
  return r;
}

export function errorResponse(err: unknown): Response {
  const status = err instanceof BadRequest ? 400 : 500;
  const message = err instanceof Error ? err.message : String(err);
  return Response.json({ error: message }, { status });
}
