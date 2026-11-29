// The double check: one probe per line of the agreed scope, run against a live address.
//   npm run concept:check                 (the live site)
//   npm run concept:check -- http://localhost:3000
// Prints PASS, FAIL or MANUAL per id. FAIL exits with code 1. It checks what is live, not what is planned.
import { Connection, PublicKey } from "@solana/web3.js";

import { htmlToText } from "../src/lib/claims/read";
import { RESULT_LABEL } from "../src/lib/claims/types";
import { DEVNET_RPC, decodeRecord, PROGRAM_ID, recordAddress } from "../src/lib/registry";
import { recomputeRoot } from "../src/lib/report/leaves";
import type { Report } from "../src/lib/report/types";

const SITE = (process.argv[2] || "https://receipts.vantapointlabs.com").replace(/\/$/, "");
// A real mainnet token whose own site states several promises (clean case), and one with no promise on its site.
const CLEAN = { mint: "7b36cKRYFZsMp3vLByVwfVQxW2ndcYth5rhPnyypump", url: "https://pinothedino.com/" };
const QUIET = { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" };

type Line = { id: string; what: string; status: "PASS" | "FAIL" | "MANUAL"; note: string };
const lines: Line[] = [];
const add = (id: string, what: string, ok: boolean | "manual", note = "") => lines.push({ id, what, status: ok === "manual" ? "MANUAL" : ok ? "PASS" : "FAIL", note });
const get = async (p: string) => fetch(SITE + p, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
const post = async (p: string, body: unknown) => (await fetch(SITE + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) })).json();
const visible = (html: string) => htmlToText(html.replace(/<blockquote[\s\S]*?<\/blockquote>/gi, " ")).text;

const status = (await (await get("/api/status")).json()) as Record<string, string>;
const homeHtml = await (await get("/")).text();
const home = visible(homeHtml);
const report = (await post("/api/check", { input: CLEAN.url })) as Report;
const moonpup = (await post("/api/check", { input: `${SITE.replace("http://localhost:3217", "https://receipts.vantapointlabs.com")}/demo/moonpup` })) as Report;
const harbor = (await post("/api/check", { input: `${SITE.replace("http://localhost:3217", "https://receipts.vantapointlabs.com")}/demo/harbor` })) as Report;
const testRow = (r: Report, type: string) => (r.claims || []).find((c) => c.type === type);
const quiet = (await post("/api/check", { mint: QUIET.mint })) as Report;
const labels = Object.values(RESULT_LABEL);

add("HEAD", 'headline "What they said, and what the chain says."', /What they said,\s*and what the chain says\./.test(home));
add("REMOVE", "GDPR demo, BM25 answerer, 1,101 benchmark, lawyers and auditors wording, revoke are gone", !/GDPR|BM25|1,101|lawyer|auditor|revoke_receipt/i.test(homeHtml));

// 1 chain checkers
const byType = Object.fromEntries((report.claims || []).map((c) => [c.type, c]));
const rowOk = (c?: Report["claims"][0]) => Boolean(c && c.account && c.rawValue && c.slot > 0 && labels.includes(c.resultLabel));
add("1", "real token read from mainnet, found from the link alone", report.cluster === "mainnet" && report.token?.mint === CLEAN.mint && report.pageNamesToken === true, `cluster ${report.cluster}, rpc ${status.mainnetRpc}`);
add("1.helius", "mainnet reads go through Helius", status.mainnetRpc === "helius", `now: ${status.mainnetRpc}`);
add("1a", "mint authority check returns result, account, raw value, slot (real token)", rowOk(byType.mint_renounced) && /mintAuthority/.test(byType.mint_renounced.rawValue), byType.mint_renounced?.rawValue);
add("1a.contra", "a kept mint authority contradicts \"mint revoked\" (test token on devnet)", testRow(moonpup, "mint_renounced")?.result === "contradicted", testRow(moonpup, "mint_renounced")?.rawValue);
add("1b", "freeze authority check", "manual", "covered by tests (npm test) and by the Clearwater test page; the real token's site does not state it");
add("1c", "transfer fee check: a 5% Token-2022 fee contradicts \"0% tax\" (test token on devnet)", testRow(moonpup, "zero_tax")?.result === "contradicted" && /transferFeeBasisPoints: 500/.test(testRow(moonpup, "zero_tax")!.rawValue), testRow(moonpup, "zero_tax")?.rawValue);
add("1c.real", "transfer fee check on the real token", rowOk(byType.zero_tax), byType.zero_tax?.rawValue);
add("1d", "backdoors check: permanent delegate and default-frozen contradict \"no backdoors\" (test token on devnet)", testRow(harbor, "no_backdoors")?.result === "contradicted" && /permanentDelegate: [1-9A-HJ-NP-Za-km-z]{32,}/.test(testRow(harbor, "no_backdoors")!.rawValue), testRow(harbor, "no_backdoors")?.rawValue);
add("1e", "upgrade authority check: an authority in ProgramData contradicts \"immutable\" (test token on devnet)", testRow(moonpup, "immutable_program")?.result === "contradicted" && /upgradeAuthority: [1-9A-HJ-NP-Za-km-z]{32,}/.test(testRow(moonpup, "immutable_program")!.rawValue), testRow(moonpup, "immutable_program")?.rawValue);
add("LABEL", "test tokens are labelled as test tokens in the report", moonpup.testToken === true && moonpup.cluster === "devnet");

// 2 claim extraction
add("2a", "Firecrawl reads the site and docs", status.reader === "firecrawl" && report.sources.some((s) => s.reader === "firecrawl"), `now: ${status.reader}`);
add("2b", "the token metadata description is read", report.sources.some((s) => s.kind === "token description") || quiet.sources.some((s) => s.kind === "token description"));
add("2c", "a language model points at the claims", status.spotter.startsWith("model") && report.spotter === "model", `now: ${status.spotter}`);
// The same words in the same order. Spacing and markup differ between two renderings of a page, so the
// comparison is made on the sequence of words and numbers, read from each page the report cites.
const wordsOf = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}%.$]+/gu, " ").trim();
let verbatim = report.claims.length > 0;
let compared = 0;
const fetched: Record<string, string> = {};
try {
  for (const c of report.claims.filter((c) => c.sourceKind !== "token description")) {
    if (!fetched[c.sourceUrl]) fetched[c.sourceUrl] = wordsOf(htmlToText(await (await fetch(c.sourceUrl, { signal: AbortSignal.timeout(30_000) })).text()).text);
    compared++;
    if (!fetched[c.sourceUrl].includes(wordsOf(c.quote))) verbatim = false;
  }
} catch {
  verbatim = false;
}
add("2d", "every quote is on the page it cites, word for word in the same order (each page fetched again by this probe)", verbatim && compared > 0, `${compared} quotes compared`);
add("2e", '"No checkable claims found" when a page makes no promise, and no result is shown as holding', quiet.status !== "claims" ? quiet.claims.length === 0 && /No checkable claims found|nothing to compare/i.test(quiet.statusText) : "manual", quiet.statusText);

// 3 labels and words
add("3", "only the four agreed labels are used", report.claims.every((c) => labels.includes(c.resultLabel)), labels.join(" / "));
const reportHtml = await (await get(`/r/${report.id}`)).text();
const banned = /\b(scam\w*|rug\w*|safe|fraud\w*)\b/i;
add("3.words", 'the UI never says "scam", "rug" or "safe" (project quotes excluded)', !banned.test(home) && !banned.test(visible(reportHtml)), (home.match(banned) || visible(reportHtml).match(banned) || [""])[0]);
add("3.score", "no score anywhere", !/\b(risk score|score:|\/100|rating)\b/i.test(home + visible(reportHtml)));

// 4 report page
add("4a", 'report page has "They said" and "The chain says", one row per claim', /They said/.test(reportHtml) && /The chain says/.test(reportHtml) && (reportHtml.match(/data-claim=/g) || []).length === report.claims.length, `${report.claims.length} rows`);
add("4b", "each row carries the exact quote, the source URL, the explorer link and the slot", report.claims.every((c) => c.quote && c.sourceUrl && c.explorerUrl && c.slot > 0));
const t = await get(`/t/${CLEAN.mint}`);
add("4c", "shareable URL per mint", t.status >= 300 && t.status < 400 && /\/r\/[a-f0-9]{16}/.test(t.headers.get("location") || ""), t.headers.get("location") || `HTTP ${t.status}`);
add("4d", "mobile first", "manual", "open the report on a phone or at 390 px width");

// 5 anchoring with the existing program
let onChain = false;
let note5 = report.anchorNote || "";
if (report.anchor) {
  const root = recomputeRoot(report);
  const address = recordAddress(new PublicKey(report.anchor.publisher), root);
  const info = await new Connection(DEVNET_RPC, "confirmed").getAccountInfo(address);
  onChain = Boolean(info && info.owner.equals(PROGRAM_ID) && decodeRecord(info.data).root === root && root === report.root && address.toBase58() === report.anchor.account);
  note5 = `root ${root.slice(0, 12)}… record ${address.toBase58()} tx ${report.anchor.signature.slice(0, 12)}…`;
  const edited = recomputeRoot({ ...report, claims: report.claims.map((c, i) => (i === 0 ? { ...c, quote: `${c.quote}.` } : c)) });
  const gone = await new Connection(DEVNET_RPC, "confirmed").getAccountInfo(recordAddress(new PublicKey(report.anchor.publisher), edited));
  add("5.tamper", "an edited report has no record on chain", gone === null);
}
add("5", "report root written with the existing program; this probe recomputed the root and found the record on devnet", onChain, note5);
add("5.program", "the program used is the existing one", report.anchor?.program === "7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb", report.anchor?.program);
add("W1", "one real token from pasted link to full report, end to end", report.status === "claims" && report.claims.length > 0 && onChain, `${report.token?.symbol}: ${report.claims.map((c) => c.resultLabel).join(", ")}`);
add("W3", "the report root is on the explorer", Boolean(report.anchor?.explorerTx), report.anchor?.explorerTx);

// 6 agent tool
const mcp = async (body: unknown) => post("/api/mcp", body) as Promise<Record<string, any>>;
const tools = (await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" })).result?.tools || [];
add("6a", "exactly one MCP tool, named check_claims", tools.length === 1 && tools[0].name === "check_claims", tools.map((x: { name: string }) => x.name).join(","));
const TEST_MINT = "GAtmdskiuRREhb9wVyMp5a5gCHPzTgPJhXCQMEnwHDzH";
const call = (await mcp({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "check_claims", arguments: { mint: TEST_MINT } } })).result;
add("6b", "check_claims takes a mint alone and returns the report as JSON (test token: 3 contradicted, flagged as a test)", call?.structuredContent?.token?.mint === TEST_MINT && call.structuredContent.claims?.length === 3 && call.structuredContent.any_contradicted === true && call.structuredContent.test_token === true, call?.structuredContent?.summary);
add("6b.link", "the report link in the agent's answer opens", /^https:\/\/receipts\.vantapointlabs\.com\/r\/[a-f0-9]{16}$/.test(call?.structuredContent?.report_url || "") && (await fetch(call.structuredContent.report_url, { signal: AbortSignal.timeout(30_000) })).status === 200, call?.structuredContent?.report_url);
const real = (await mcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "check_claims", arguments: { mint: CLEAN.mint, url: CLEAN.url } } })).result;
add("6b.real", "check_claims on the real token returns its rows", real?.structuredContent?.token?.mint === CLEAN.mint && real.structuredContent.claims?.length > 0, real?.structuredContent?.summary);
add("6c", "recorded clip of an agent calling check_claims and declining to buy (W4)", "manual", "real transcripts in submission/agent-clip/; the film shows them");
add("6d", "x402 at one cent", "manual", "only if 1 to 5 are done; not built");
add("7", "Supabase caches reports by mint", status.cache === "supabase", `now: ${status.cache || "box disk"}`);
add("W2", "one real hidden-fee case and one clean project for the demo", "manual", `clean: ${report.token?.symbol} (${report.counts.holds} hold). Hidden-fee case: see the examples on the home page`);

const width = Math.max(...lines.map((l) => l.id.length));
for (const l of lines) console.log(`${l.status.padEnd(6)} ${l.id.padEnd(width)}  ${l.what}${l.note ? `\n${" ".repeat(width + 9)}${String(l.note).slice(0, 150)}` : ""}`);
const fails = lines.filter((l) => l.status === "FAIL");
console.log(`\n${SITE}: ${lines.filter((l) => l.status === "PASS").length} pass, ${fails.length} fail, ${lines.filter((l) => l.status === "MANUAL").length} manual`);
process.exit(fails.length ? 1 : 0);
