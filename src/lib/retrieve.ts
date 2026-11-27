import type { Chunk } from "./documents";

const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have how i if in into is it its " +
    "may must no not of on or our shall should so than that the their them then there these they this those to " +
    "under until upon was we were what when where which while who whom why will with within without would you your"
  ).split(" "),
);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().normalize("NFKD").match(/[a-z0-9]+/g) ?? [])
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(stem);
}

/** Small suffix stripper, enough to join "terminate", "terminated" and "termination". */
export function stem(token: string): string {
  if (/^\d+$/.test(token)) return token;
  let t = token;
  if (t.length > 4 && /i(es|ed)$/.test(t)) t = t.slice(0, -3) + "y";
  for (const suffix of ["ations", "ation", "ions", "ion", "ings", "ing", "ments", "ment", "ed", "es", "s", "ly"]) {
    if (t.length > suffix.length + 3 && t.endsWith(suffix)) {
      t = t.slice(0, -suffix.length);
      break;
    }
  }
  if (t.length > 4 && t.endsWith("e")) t = t.slice(0, -1);
  if (t.length > 5 && t.endsWith("at")) t = t.slice(0, -2);
  return t;
}

export type Scored = { chunk: Chunk; score: number; coverage: number };

/** BM25 over chunks. Runs fully offline, no model and no API key. */
export function rankChunks(query: string, chunks: Chunk[], k1 = 1.2, b = 0.75): Scored[] {
  const q = Array.from(new Set(tokenize(query)));
  if (q.length === 0 || chunks.length === 0) return [];
  const docs = chunks.map((c) => tokenize(c.text));
  const avgLen = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const n = docs.length;
  return chunks
    .map((chunk, i) => {
      const tf = new Map<string, number>();
      for (const t of docs[i]) tf.set(t, (tf.get(t) ?? 0) + 1);
      let score = 0;
      let matched = 0;
      for (const term of q) {
        const f = tf.get(term) ?? 0;
        if (f === 0) continue;
        matched += 1;
        const idf = Math.log(1 + (n - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5));
        score += (idf * (f * (k1 + 1))) / (f + k1 * (1 - b + (b * docs[i].length) / avgLen));
      }
      return { chunk, score, coverage: matched / q.length };
    })
    .filter((s) => s.score > 0)
    .sort((a, b2) => b2.score - a.score || a.chunk.docId.localeCompare(b2.chunk.docId) || a.chunk.index - b2.chunk.index);
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?;])\s+(?=[A-Z0-9("])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * The sentence in a chunk that shares the most query terms. Clause numbers and
 * short headings ("4. Termination for convenience.") are skipped unless they
 * are all there is, so the quote carries the actual rule.
 */
export function bestSentence(query: string, text: string): string {
  const q = new Set(tokenize(query));
  const sentences = splitSentences(text)
    .map((s) => s.replace(/^\(?\d+(\.\d+)*[.)]\s*/, "").trim())
    .filter(Boolean);
  const substantive = sentences.filter((s) => s.split(/\s+/).length >= 6);
  const pool = substantive.length > 0 ? substantive : sentences;
  let best = "";
  let bestScore = -1;
  for (const s of pool) {
    const score = tokenize(s).filter((t) => q.has(t)).length;
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return best || text;
}
