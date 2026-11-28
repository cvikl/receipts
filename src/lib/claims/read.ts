// Reads a project's public pages into plain text. Firecrawl when a key is set (it renders
// JavaScript sites and PDFs), a plain fetch otherwise.
import type { Source, SourceKind } from "./types";

const MAX_CHARS = 60_000;
const DOC_HINT = /(docs?|documentation|whitepaper|litepaper|tokenomics|faq|about|security|audit|gitbook|roadmap)/i;

export function firecrawlEnabled(): boolean {
  return Boolean(process.env.FIRECRAWL_API_KEY);
}

/** Refuses addresses inside our own network. The reader only ever fetches public pages. */
export function publicUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host === "localhost") return null;
  if (/^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return null;
  if (host.includes(":") || host.startsWith("[")) return null;
  return url;
}

/** Markdown to the plain text a visitor reads: link labels stay, URLs and markup go. */
export function markdownToText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/[*_`~]{1,3}/g, "")
    .replace(/\|/g, " ")
    .replace(/^[\s:-]+$/gm, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_CHARS);
}

const NAMED: Record<string, string> = { mdash: "\u2014", ndash: "\u2013", hellip: "\u2026", lsquo: "\u2018", ldquo: "\u201C", rdquo: "\u201D", bull: "\u2022", middot: "\u00B7", copy: "\u00A9", reg: "\u00AE", trade: "\u2122", euro: "\u20AC", pound: "\u00A3" };
function codePoint(n: number): string {
  try {
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
  } catch {
    return " ";
  }
}

export function htmlToText(html: string): { title: string; text: string; links: string[] } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ").trim();
  const links = [...html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)].map((m) => m[1]);
  const body = html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|section|article|tr|br)\s*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  // Only the text a visitor can see. Description tags and structured data are left out.
  const decoded = body
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&rsquo;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => codePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => codePoint(parseInt(n, 16)))
    .replace(/&(mdash|ndash|hellip|lsquo|ldquo|rdquo|bull|middot|copy|reg|trade|euro|pound);/g, (_, n: string) => NAMED[n] || " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
  return { title, text: decoded.slice(0, MAX_CHARS), links };
}

type Page = { url: string; title: string; text: string; links: string[]; reader: Source["reader"] };

async function viaFirecrawl(url: string): Promise<Page | null> {
  const res = await fetch("https://api.firecrawl.dev/v1/scrape", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}` },
    body: JSON.stringify({ url, formats: ["markdown", "links"], onlyMainContent: false, timeout: 25_000 }),
    signal: AbortSignal.timeout(40_000),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    success?: boolean;
    data?: { markdown?: string; links?: string[]; metadata?: { title?: string; description?: string; sourceURL?: string } };
  };
  if (!body.success || !body.data?.markdown) return null;
  return {
    url: body.data.metadata?.sourceURL || url,
    title: body.data.metadata?.title || "",
    text: markdownToText(body.data.markdown),
    links: body.data.links || [],
    reader: "firecrawl",
  };
}

async function viaFetch(url: string): Promise<Page | null> {
  const res = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; ReceiptsReader/1.0)", accept: "text/html,text/plain;q=0.9" },
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return null;
  const type = res.headers.get("content-type") || "";
  if (!/text|html|json/.test(type)) return null;
  const raw = (await res.text()).slice(0, 1_500_000);
  const page = htmlToText(raw);
  return { url: res.url || url, title: page.title, text: page.text, links: page.links, reader: "fetch" };
}

export async function readPage(raw: string): Promise<Page | null> {
  const url = publicUrl(raw);
  if (!url) return null;
  if (firecrawlEnabled()) {
    try {
      const page = await viaFirecrawl(url.toString());
      if (page && page.text.length > 0) return page;
    } catch {
      // fall through to the plain fetch
    }
  }
  try {
    return await viaFetch(url.toString());
  } catch {
    return null;
  }
}

/** The site's first page plus up to `extra` pages that look like docs, tokenomics or a whitepaper. */
export async function readSite(raw: string, extra = 3): Promise<{ sources: Source[]; rawText: string }> {
  const first = await readPage(raw);
  if (!first) return { sources: [], rawText: "" };
  const sources: Source[] = [{ url: first.url, kind: "website", reader: first.reader, title: first.title, text: first.text }];
  const home = new URL(first.url);
  const root = home.hostname.replace(/^www\./, "").split(".").slice(-2).join(".");
  const picked: string[] = [];
  for (const link of first.links) {
    let u: URL;
    try {
      u = new URL(link, first.url);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || !u.hostname.endsWith(root)) continue;
    u.hash = "";
    const s = u.toString();
    if (s === first.url || s === home.origin + "/" || picked.includes(s)) continue;
    if (!DOC_HINT.test(u.pathname + u.hostname)) continue;
    if (/\.(png|jpe?g|svg|gif|webp|ico|css|js|zip)$/i.test(u.pathname)) continue;
    picked.push(s);
    if (picked.length >= extra) break;
  }
  const pages = await Promise.all(picked.map((p) => readPage(p).catch(() => null)));
  for (const page of pages) {
    if (page && page.text.length > 40) {
      sources.push({ url: page.url, kind: "docs" as SourceKind, reader: page.reader, title: page.title, text: page.text });
    }
  }
  const rawText = [first.text, ...first.links, ...pages.map((p) => p?.text || "")].join("\n");
  return { sources, rawText };
}

const IPFS_GATEWAYS = ["https://ipfs.io/ipfs/", "https://gateway.pinata.cloud/ipfs/", "https://dweb.link/ipfs/"];

/** The addresses to try for a metadata link. IPFS content is the same on every gateway, and gateways come and go. */
export function metadataUrls(uri: string): string[] {
  const cid = uri.match(/^ipfs:\/\/(?:ipfs\/)?(.+)$/)?.[1] || uri.match(/\/ipfs\/([A-Za-z0-9]{40,}(?:\/[^?#]*)?)/)?.[1];
  if (cid) return IPFS_GATEWAYS.map((g) => g + cid);
  return [uri.replace(/^ar:\/\//, "https://arweave.net/")];
}

/** The token's own description, from the JSON file its on-chain metadata points to. */
export async function readTokenDescription(uri: string): Promise<{ source: Source | null; website: string | null }> {
  for (const candidate of metadataUrls(uri)) {
    const url = publicUrl(candidate);
    if (!url) continue;
    try {
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8_000), headers: { accept: "application/json" } });
      if (!res.ok) continue;
      const json = JSON.parse((await res.text()).slice(0, 200_000)) as Record<string, unknown>;
      const pick = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
      const ext = (json.extensions || {}) as Record<string, unknown>;
      const website = pick(json.website) || pick(json.external_url) || pick(ext.website) || null;
      const description = pick(json.description);
      if (!description) return { source: null, website };
      return {
        source: { url: url.toString(), kind: "token description", reader: "chain metadata", title: pick(json.name) || "Token description", text: description.slice(0, 8000) },
        website,
      };
    } catch {
      // try the next gateway
    }
  }
  return { source: null, website: null };
}
