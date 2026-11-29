import { Checker, type Example } from "@/components/Checker";
import { SolanaMark } from "@/components/SolanaMark";
import { DEMO_PROJECTS } from "@/lib/demo-projects";
import { PROGRAM_ID } from "@/lib/registry";
import { firecrawlEnabled } from "@/lib/claims/read";
import { modelEnabled } from "@/lib/claims/model";
import census from "@/lib/census.json";
import { EXAMPLES } from "@/lib/report/examples";

// The page says which reader and spotter this server is running right now, so it is rendered per request.
export const dynamic = "force-dynamic";

const SITE = "https://receipts.vantapointlabs.com";
const REPO = "https://github.com/cvikl/receipts";
const PROGRAM = PROGRAM_ID.toBase58();
const PROGRAM_URL = `https://solscan.io/account/${PROGRAM}?cluster=devnet`;

const TYPES: [string, string][] = [
  ["“Mint renounced”, “fixed supply”", "The mint authority on the token's mint account. Empty means nobody can create new tokens."],
  ["“Freeze authority revoked”", "The freeze authority on the mint account. Empty means nobody can freeze a holder's tokens."],
  ["“0% tax”, “no fees”", "The Token-2022 transfer fee on the mint. Any fee above zero contradicts the promise."],
  ["“No backdoors”", "Permanent delegate, transfer hook and default-frozen accounts on the mint. Any of them contradicts the promise."],
  ["“Immutable contracts”", "The upgrade authority in the program's data account. A key there can replace the code."],
  ["“Total supply 1 billion”", "Supply and decimals on the mint account, compared with the figure on the page."],
  ["“Metadata locked”", "The mutable flag on the token's metadata."],
];

export default function Home() {
  const firecrawl = firecrawlEnabled();
  const model = modelEnabled();
  const featured = EXAMPLES.reports.find((r) => r.id === EXAMPLES.featured) || EXAMPLES.reports[0] || null;
  const examples: Example[] = EXAMPLES.reports.map((r) => {
    const test = DEMO_PROJECTS.find((p) => p.mint === r.token?.mint);
    const parts: string[] = [];
    if (r.counts.contradicted) parts.push(`${r.counts.contradicted} contradicted`);
    if (r.counts.holds) parts.push(r.counts.holds === r.claims.length ? `${r.counts.holds} of ${r.claims.length} hold` : `${r.counts.holds} hold`);
    if (r.counts.partly) parts.push(`${r.counts.partly} partly ${r.counts.partly === 1 ? "holds" : "hold"}`);
    const what = parts.join(", ");
    return {
      label: test ? `${test.name}, a test token: ${what}` : `${r.token?.symbol || "Token"}, a real token: ${what}`,
      input: r.input.url || r.token?.mint || "",
      id: r.id,
    };
  });

  return (
    <main>
      <div className="notice">
        <span className="tagpill">Dev3pack</span>
        <span>Built on Solana.</span>
        <a href={PROGRAM_URL} target="_blank" rel="noreferrer">
          <SolanaMark id="sol-notice" />
          Our program on devnet
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M6 3.5 10.5 8 6 12.5" />
          </svg>
        </a>
      </div>

      <Checker initial={featured} examples={examples}>
        <h1>
          What they said,
          <br />
          and what the chain says.
        </h1>
        <p className="lede">Every Solana token makes promises. Almost nobody checks them. Receipts quotes each promise word for word and reads the answer from the chain.</p>
      </Checker>

      <section className="frame stats">
        <dl>
          <div>
            <dd>{census.tokens}</dd>
            <dt>real tokens checked</dt>
          </div>
          <div>
            <dd>{census.promises}</dd>
            <dt>promises found on their sites</dt>
          </div>
          <div>
            <dd>{census.holds}</dd>
            <dt>hold</dt>
          </div>
          <div>
            <dd>
              {census.contradicted}
              <small>and {census.partly} partly hold</small>
            </dd>
            <dt>contradicted by the chain</dt>
          </div>
        </dl>
        <p className="source-line">
          Sample: {census.tokens} Solana tokens that list their own website, taken from DexScreener&apos;s public search and latest-profile results on 28 and 29 November 2026. Each site was rendered once and read for the seven kinds of promise: {census.pagesWithText} pages had readable text and {census.tokensWithPromise} tokens made at least one promise. Their accounts were read from mainnet on {census.date}. {census.untied} more promises sit on pages that do not name the token and are not counted either way. No real token in this sample broke a promise, so the contradicted report on this page is a test token we made, and it is labelled as one.
        </p>
      </section>

      <section className="frame sec" id="how">
        <div className="sec-head">
          <h2>How a check is made</h2>
          <p>The spotter never writes a quote and never decides a result.</p>
        </div>
        <ol className="steps3">
          <li>
            <b>Read the pages</b>
            <span>
              {firecrawl
                ? "Firecrawl reads the project's site and docs, including pages built with JavaScript."
                : "The project's site and docs are fetched and reduced to the text a visitor sees. This server uses a plain fetch right now; the Firecrawl reader switches on with its key."}{" "}
              The token&apos;s own description comes from the metadata its mint points to.
            </span>
          </li>
          <li>
            <b>Cut the quote</b>
            <span>
              {model
                ? "A language model points at the first and last words of a sentence."
                : "A spotter points at the sentence: fixed patterns on this server right now, a language model when its key is set."}{" "}
              Code cuts the quote out of the page text. If the words are not on the page, the claim is dropped.
            </span>
          </li>
          <li>
            <b>Read the chain</b>
            <span>One plain function per promise reads the account that settles it on Solana mainnet and returns the value, the account and the slot.</span>
          </li>
        </ol>
      </section>

      <section className="frame sec">
        <div className="sec-head">
          <h2>The promises Receipts checks</h2>
          <p>Seven kinds, each settled by one account. Every row ends in one of four results: Holds, Contradicted by the chain, Partly holds, or Cannot be checked from public data.</p>
        </div>
        <table className="types">
          <thead>
            <tr>
              <th>As projects write it</th>
              <th>What Receipts reads on Solana</th>
            </tr>
          </thead>
          <tbody>
            {TYPES.map(([said, read]) => (
              <tr key={said}>
                <td>{said}</td>
                <td className="muted">{read}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="frame sec" id="agents">
        <div className="sec-head">
          <h2>Agents check before they buy</h2>
          <p>
            One MCP tool, <code>check_claims</code>. It takes a mint and returns the same report as JSON.
          </p>
        </div>
        <div className="duo">
          <figure className="plate">
            <figcaption>Add the tool to an agent</figcaption>
            <div className="code">
              <div className="code-file">terminal</div>
              <pre>
                <code>{`claude mcp add --transport http receipts \\\n  ${SITE}/api/mcp`}</code>
              </pre>
            </div>
            <p>Then ask the agent to buy a token. It calls the tool first, reads each promise beside the chain value, and declines when one is contradicted.</p>
          </figure>
          <figure className="plate">
            <figcaption>Or call it over HTTP</figcaption>
            <div className="code">
              <div className="code-file">terminal</div>
              <pre>
                <code>{`curl "${SITE}/api/check\\\n  ?mint=<token address>&format=agent"`}</code>
              </pre>
            </div>
            <p>No account and no key. The answer names every account it read, so the agent, or its owner, can open each one.</p>
          </figure>
        </div>
      </section>

      <section className="frame sec">
        <div className="sec-head">
          <h2>
            <SolanaMark id="sol-sec" />
            What Solana does here
          </h2>
        </div>
        <dl className="spec">
          <div>
            <dt>The facts</dt>
            <dd>Every result is read from Solana mainnet accounts: the mint, its Token-2022 extensions, the token metadata and the program data account. SPL Token and Token-2022 are both read.</dd>
            <dd className="mono" />
          </div>
          <div>
            <dt>The record</dt>
            <dd>Each report becomes a Merkle tree, one leaf per row. Our Anchor program stores the root in an account whose address is derived from the publisher and the root itself. While it lives on devnet, our key can still upgrade the program.</dd>
            <dd className="mono">
              <a href={PROGRAM_URL} target="_blank" rel="noreferrer">
                {PROGRAM.slice(0, 6)}…{PROGRAM.slice(-6)}
              </a>
            </dd>
          </div>
          <div>
            <dt>The check</dt>
            <dd>Your browser recomputes the root from the quotes, results and chain values in front of you and asks a devnet node for that address. An edited report gives another address, and nothing is there.</dd>
            <dd className="mono" />
          </div>
          <div>
            <dt>The split</dt>
            <dd>Tokens live on mainnet, so our server reads them there. The program on devnet stores only the root of each report; it does not read the token itself. Records are written with test funds.</dd>
            <dd className="mono" />
          </div>
        </dl>
      </section>

      <section className="frame sec" id="deck">
        <div className="sec-head">
          <h2>The deck</h2>
          <p>
            Fourteen slides on the problem, the product and the team. <a href="/deck/receipts-deck.pdf">Download the PDF</a>.
          </p>
        </div>
        <div className="deck">
          {Array.from({ length: 14 }, (_, i) => {
            const n = String(i + 1).padStart(2, "0");
            return (
              <a key={n} href={`/deck/slide-${n}.jpg`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/deck/slide-${n}.jpg`} alt={`Slide ${i + 1} of 14`} width={1270} height={716} loading="lazy" />
              </a>
            );
          })}
        </div>
      </section>

      <section className="frame sec ends">
        <div>
          <h2>What a report is</h2>
          <dl className="limits">
            <div>
              <dt>It shows</dt>
              <dd>The project&apos;s exact words, where they were found, the value on the chain, the account and the slot.</dd>
            </div>
            <div>
              <dt>It never</dt>
              <dd>Gives a score, judges a project, or calls a promise untrue. It says what the chain data shows at a named slot.</dd>
            </div>
            <div>
              <dt>It skips</dt>
              <dd>Liquidity, locks and team holdings. A page with no checkable promise gets “No checkable claims found”, never a clean result.</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>
                Open source, MIT. <a href={REPO}>github.com/cvikl/receipts</a>
              </dd>
            </div>
          </dl>
        </div>
        <div>
          <h2>Team</h2>
          <p>
            Timotej Cvikl, University of Ljubljana: computer science, software engineering.
            <br />
            Bernard Liu, University of Cambridge: IP and technology governance.
          </p>
        </div>
      </section>
    </main>
  );
}
