// Finds checkable claims in page text. A spotter only POINTS at a sentence; the quote is then
// cut from the page text by offsets, so a quote can never contain a word the page does not.
import type { Claim, ClaimType, Source } from "./types";

type Pattern = { type: ClaimType; re: RegExp; value?: (m: RegExpMatchArray) => string | undefined };

// A unit only counts when it is a whole word: "1,000,000,000 MOONPUP" has no unit.
const NUM = String.raw`(\d[\d,._ ]*\d|\d)(?:\s*(thousand|million|billion|trillion|mm|bn|k|m|b|t)\b)?`;
const BIG = String.raw`(?:(\d[\d,._ ]*\d|\d)\s*(thousand|million|billion|trillion|mm|bn|k|m|b|t)\b|(\d{1,3}(?:[,._ ]\d{3}){2,}|\d{7,}))`;
const DONE = String.raw`(renounced|revoked|disabled|removed|burn(?:ed|t)|destroyed|null(?:ed)?|off)`;
const IS = String.raw`(?:\s+(?:is|are|was|were|has\s+been|have\s+been|have|has|got))?`;

const PATTERNS: Pattern[] = [
  // "all authorities" wording is checked against mint AND freeze authority.
  {
    type: "mint_renounced",
    re: new RegExp(String.raw`\b(?:all\s+)?(?:contract|ownership|authorit(?:y|ies))${IS}\s+(?:fully\s+)?(?:renounced|revoked)\b`, "i"),
    value: () => "all",
  },
  { type: "mint_renounced", re: new RegExp(String.raw`\bmint(?:ing)?(?:\s+(?:authority|function|key))?${IS}\s*:?\s*${DONE}\b`, "i") },
  { type: "mint_renounced", re: /\b(?:renounced|revoked|disabled|no)\s+mint(?:\s+authority|ing)?\b/i },
  { type: "mint_renounced", re: /\bfixed\s+supply\b/i },
  { type: "mint_renounced", re: /\bno\s+(?:more|new|additional)\s+tokens?\s+(?:can|will)(?:\s+ever)?\s+be\s+(?:minted|created)\b/i },
  { type: "mint_renounced", re: /\b(?:can(?:not|'t|’t)|can\s+never)\s+(?:be\s+)?mint(?:ed)?\b/i },
  { type: "mint_renounced", re: /\bnon[- ]?mintable\b/i },

  { type: "freeze_revoked", re: new RegExp(String.raw`\bfreeze(?:\s+(?:authority|function))?${IS}\s*:?\s*${DONE}\b`, "i") },
  { type: "freeze_revoked", re: /\b(?:renounced|revoked|disabled|no)\s+freeze(?:\s+authority)?\b/i },
  { type: "freeze_revoked", re: /\b(?:can(?:not|'t|’t)|unable\s+to|no\s+one\s+can|nobody\s+can)\s+freeze\b/i },

  // A supply figure is a large number: at least seven digits, or a number with a unit word.
  // It must follow "total supply" directly ("Total supply: 1,000,000,000"), so that
  // "5% of total supply · 5 future unlocks" is not read as a supply of 5.
  {
    type: "total_supply",
    re: new RegExp(String.raw`\b(?:total|max(?:imum)?|fixed|token)\s+supply\s*(?:(?:is|of|at|capped\s+at|:|=|-|–|—)\s*)?${BIG}(?![\d%])`, "i"),
    value: (m) => `${m[1] || m[3]} ${m[2] || ""}`.trim(),
  },
  {
    type: "total_supply",
    re: new RegExp(String.raw`(?<![\d.,%])${BIG}\s+(?:total|max(?:imum)?|fixed)\s+supply\b`, "i"),
    value: (m) => `${m[1] || m[3]} ${m[2] || ""}`.trim(),
  },

  { type: "zero_tax", re: /\b(?:0|zero|no)\s?%?\s*(?:buy|sell|transfer|transaction|trading)?\s*(?:(?:\/|and|&)\s*(?:buy|sell)\s*)?tax(?:es)?\b/i },
  { type: "zero_tax", re: /\btax(?:es)?\s*:?\s*(?:0\s?%|0\s?\/\s?0|zero|none)/i },
  { type: "zero_tax", re: /\b0\s?\/\s?0\s+tax(?:es)?\b/i },
  { type: "zero_tax", re: /\btax[- ]free\b/i },
  { type: "zero_tax", re: /\b(?:0\s?%|zero|no)\s+(?:transfer|transaction)\s+fees?\b/i },

  { type: "no_backdoors", re: /\bno\s+(?:hidden\s+)?back\s?doors?\b/i },
  { type: "no_backdoors", re: /\b(?:your|holders?[’']?|users?[’']?)\s+(?:tokens|funds)\s+are\s+(?:always\s+|100%\s+)?safe\b/i },
  { type: "no_backdoors", re: /\bno\s+hidden\s+(?:functions?|mint|permissions|code)\b/i },
  { type: "no_backdoors", re: /\b(?:can(?:not|'t|’t)|can\s+never|no\s+one\s+can|nobody\s+can)\s+(?:move|take|seize|burn|touch)\s+your\s+tokens\b/i },

  { type: "immutable_program", re: /\bimmutable\s+(?:smart\s+)?(?:contracts?|programs?|protocol|code)\b/i },
  { type: "immutable_program", re: /\b(?:contracts?|programs?|protocol|code)\s+(?:is|are)\s+(?:fully\s+|completely\s+)?immutable\b/i },
  { type: "immutable_program", re: /\bnon[- ]?upgrade?able\b/i },
  { type: "immutable_program", re: /\b(?:not|cannot\s+be|can(?:'t|’t)\s+be|can\s+never\s+be)\s+upgrade?(?:d|able)\b/i },
  { type: "immutable_program", re: new RegExp(String.raw`\bupgrade\s+authority${IS}\s*:?\s*${DONE}\b`, "i") },

  { type: "metadata_locked", re: /\bmetadata(?:\s+(?:is|are|has\s+been))?\s*:?\s*(?:locked|immutable|frozen)\b/i },
  { type: "metadata_locked", re: /\bimmutable\s+metadata\b/i },
];

// A sentence about the future, a question or a negation is not a claim about the chain today.
const NOT_NOW = /\b(?:will|soon|plan(?:ned|s)?\s+to|going\s+to|once\s+we|after\s+(?:launch|listing)|if\s+we|should\s+be|to\s+be\s+(?:burn|renounc|revok))\b/i;
const NEGATED = /\b(?:not|isn[’']t|aren[’']t|hasn[’']t|haven[’']t|never\s+been)\s+(?:yet\s+)?(?:renounced|revoked|burn(?:ed|t)|locked|immutable)\b/i;

// A sentence that reports what someone else says ("pump.fun says ...") is not this project's promise.
const REPORTED = /\b(?:says|said|states|stated|according\s+to|claims?\s+that|reportedly)\b/i;

/** The supply figure written in a piece of page text, or undefined. Read by code, never supplied by a model. */
export function supplyFigure(quote: string): string | undefined {
  const m = quote.match(new RegExp(BIG, "i"));
  return m ? `${m[1] || m[3]} ${m[2] || ""}`.trim() : undefined;
}

/** True when the text speaks of all authorities, the contract or ownership being renounced. */
export function allAuthorities(quote: string): boolean {
  return /\b(?:all\s+authorit|contract|ownership|authorities)/i.test(quote) && /\b(?:renounced|revoked)\b/i.test(quote);
}

/** True for a sentence that states something as this project's own present fact. */
export function isOwnPresentClaim(sentence: string): boolean {
  return !sentence.trim().endsWith("?") && !NOT_NOW.test(sentence) && !NEGATED.test(sentence) && !REPORTED.test(sentence);
}

const MAX_QUOTE = 280;

/**
 * Splits text into sentence-like segments, keeping their offsets. A sentence ends at a line
 * break, or at . ! ? followed by a space. A dot inside a word ("pump.fun", "v2.0") does not end it.
 */
export function segments(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let from = 0;
  const push = (to: number) => {
    let start = from;
    let end = to;
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end - 1])) end--;
    if (end - start >= 4) out.push({ start, end });
    from = to;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n") push(i + 1);
    else if ((ch === "." || ch === "!" || ch === "?") && (i + 1 === text.length || /\s/.test(text[i + 1]))) push(i + 1);
  }
  push(text.length);
  return out;
}

/** Narrows a long segment to a window around the match, cut at word boundaries. */
function window(text: string, seg: { start: number; end: number }, matchStart: number, matchEnd: number) {
  if (seg.end - seg.start <= MAX_QUOTE) return seg;
  let start = Math.max(seg.start, matchStart - 110);
  let end = Math.min(seg.end, matchEnd + 110);
  while (start > seg.start && !/\s/.test(text[start - 1])) start--;
  while (end < seg.end && !/\s/.test(text[end])) end++;
  return { start, end };
}

export type Pointer = { type: ClaimType; start: number; end: number; value?: string };

/** The pattern spotter: deterministic, no key, no network. */
export function spotWithPatterns(text: string): Pointer[] {
  const found: Pointer[] = [];
  const seen = new Set<ClaimType>();
  for (const seg of segments(text)) {
    const sentence = text.slice(seg.start, seg.end);
    if (sentence.trim().endsWith("?")) continue;
    for (const p of PATTERNS) {
      if (seen.has(p.type)) continue;
      const m = sentence.match(p.re);
      if (!m || m.index === undefined) continue;
      if (NOT_NOW.test(sentence) || NEGATED.test(sentence) || REPORTED.test(sentence)) continue;
      const w = window(text, seg, seg.start + m.index, seg.start + m.index + m[0].length);
      found.push({ type: p.type, start: w.start, end: w.end, value: p.value?.(m) });
      seen.add(p.type);
    }
  }
  return found;
}

/**
 * Turns pointers into claims by cutting the quote out of the source text.
 * This is the only place a quote is made, and it is always text.slice(start, end).
 */
export function cut(source: Source, pointers: Pointer[], spottedBy: Claim["spottedBy"]): Claim[] {
  const claims: Claim[] = [];
  for (const p of pointers) {
    if (p.start < 0 || p.end > source.text.length || p.end <= p.start) continue;
    const quote = source.text.slice(p.start, p.end);
    if (quote.trim().length < 4) continue;
    claims.push({ type: p.type, quote, start: p.start, end: p.end, sourceUrl: source.url, sourceKind: source.kind, value: p.value, spottedBy });
  }
  return claims;
}

/**
 * For a model that returns the first and last words of a sentence: finds that span in the
 * page text. Returns null when the words are not on the page, so the claim is dropped.
 */
export function locate(text: string, firstWords: string, lastWords: string): { start: number; end: number } | null {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ");
  const first = norm(firstWords);
  const last = norm(lastWords);
  if (first.length < 3 || last.length < 3) return null;
  const flex = (s: string) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"), "i");
  const a = text.match(flex(first));
  if (!a || a.index === undefined) return null;
  const rest = text.slice(a.index, a.index + 600);
  const b = rest.match(flex(last));
  if (!b || b.index === undefined) return null;
  const end = a.index + b.index + b[0].length;
  return end > a.index ? { start: a.index, end } : null;
}

export type Spotter = (source: Source) => Promise<Pointer[]>;

/**
 * All claims across sources, one per claim type, the website before docs before the description.
 * With a model spotter the model points and code cuts; if the model fails on a page, the pattern
 * spotter reads that page instead.
 */
export async function spotAll(sources: Source[], model?: Spotter): Promise<{ claims: Claim[]; spotter: "model" | "patterns" }> {
  const order = { website: 0, docs: 1, "token description": 2 } as const;
  const sorted = [...sources].sort((x, y) => order[x.kind] - order[y.kind]);
  const perSource = await Promise.all(
    sorted.map(async (source) => {
      if (model) {
        try {
          return { claims: cut(source, await model(source), "model"), usedModel: true };
        } catch {
          // fall through to the patterns for this page
        }
      }
      return { claims: cut(source, spotWithPatterns(source.text), "patterns"), usedModel: false };
    }),
  );
  const byType = new Map<ClaimType, Claim>();
  for (const { claims } of perSource) {
    for (const claim of claims) if (!byType.has(claim.type)) byType.set(claim.type, claim);
  }
  return { claims: [...byType.values()], spotter: perSource.some((p) => p.usedModel) ? "model" : "patterns" };
}
