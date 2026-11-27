import { normalizeText, sha256Hex } from "./hash";

export type SourceDocument = { id: string; title: string; text: string };

export type Chunk = {
  docId: string;
  title: string;
  index: number;
  text: string;
  hash: string;
};

const DOC_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export function isValidDocId(id: string): boolean {
  return DOC_ID.test(id);
}

export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || "doc";
}

/**
 * Deterministic chunking: a chunk is a paragraph (text between blank lines),
 * trimmed. Index counts non-empty paragraphs from 0. Anyone re-running this on
 * the same document gets the same chunks and hashes.
 */
export function chunkDocument(doc: SourceDocument): Chunk[] {
  if (!isValidDocId(doc.id)) throw new Error(`invalid document id: ${doc.id}`);
  const paragraphs = normalizeText(doc.text)
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return paragraphs.map((text, index) => ({
    docId: doc.id,
    title: doc.title,
    index,
    text,
    hash: sha256Hex(text),
  }));
}

export function documentHash(doc: SourceDocument): string {
  return sha256Hex(doc.text);
}
