import { chunkDocument, type Chunk, type SourceDocument } from "./documents";
import { bestSentence, rankChunks } from "./retrieve";

export const OFFLINE_MODEL_ID = "offline-extractive-bm25/v1";

export type Citation = { n: number; docId: string; chunkIndex: number };

export type AnswerResult = {
  answer: string;
  citations: Citation[];
  model: string;
  generation: "llm" | "offline-extractive";
  /** Chunks the answer was allowed to draw from, best first. */
  context: Chunk[];
  note?: string;
};

export function allChunks(docs: SourceDocument[]): Chunk[] {
  return docs.flatMap((d) => chunkDocument(d));
}

/**
 * Offline answerer: BM25 picks the best paragraphs, and from each the sentence
 * that matches the question best is quoted with its citation number. Every
 * sentence in the answer is a verbatim quote, so every claim is traceable.
 */
export function answerOffline(question: string, docs: SourceDocument[], maxSources = 3): AnswerResult {
  const ranked = rankChunks(question, allChunks(docs));
  if (ranked.length === 0) {
    return {
      answer: "",
      citations: [],
      model: OFFLINE_MODEL_ID,
      generation: "offline-extractive",
      context: [],
      note: "No passage in the documents matches the question.",
    };
  }
  const top = ranked[0].score;
  // Keep the best passage, plus others that are nearly as relevant and cover
  // most of the question's terms. Fewer, stronger citations beat many weak ones.
  const picked = ranked
    .filter((r, i) => i === 0 || (r.score >= top * 0.5 && r.coverage >= 0.6))
    .slice(0, maxSources);
  const citations: Citation[] = picked.map((p, i) => ({ n: i + 1, docId: p.chunk.docId, chunkIndex: p.chunk.index }));
  const lines = picked.map((p, i) => {
    const s = bestSentence(question, p.chunk.text).replace(/[.;:,]?$/, "");
    return `${p.chunk.title}: "${s}." [${i + 1}]`;
  });
  return {
    answer: lines.join("\n"),
    citations,
    model: OFFLINE_MODEL_ID,
    generation: "offline-extractive",
    context: picked.map((p) => p.chunk),
  };
}

/** Parses [S3]-style markers the model was told to use and renumbers them [1], [2]... */
export function renumberCitations(text: string, context: Chunk[]): { answer: string; citations: Citation[] } {
  const order: number[] = [];
  const answer = text.replace(/\[S(\d+)\]/g, (_m, d: string) => {
    const idx = Number(d) - 1;
    if (!context[idx]) return "";
    let pos = order.indexOf(idx);
    if (pos < 0) {
      order.push(idx);
      pos = order.length - 1;
    }
    return `[${pos + 1}]`;
  });
  const citations = order.map((idx, i) => ({ n: i + 1, docId: context[idx].docId, chunkIndex: context[idx].index }));
  return { answer: answer.replace(/[ \t]+\n/g, "\n").trim(), citations };
}

export function buildPrompt(question: string, context: Chunk[]): string {
  const sources = context.map((c, i) => `[S${i + 1}] (${c.title}, paragraph ${c.index + 1})\n${c.text}`).join("\n\n");
  return [
    "Answer the question using only the numbered sources below.",
    "After every sentence, cite the source it relies on with its marker, for example [S2].",
    "Cite only sources that state the fact. If the sources do not answer the question, say so in one sentence and cite nothing.",
    "Keep the answer under 120 words. Plain text, no headings, no lists.",
    "",
    "SOURCES",
    sources,
    "",
    `QUESTION: ${question}`,
  ].join("\n");
}
