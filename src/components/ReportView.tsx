import { DEMO_PROJECTS } from "@/lib/demo-projects";
import type { Report, ReportClaim } from "@/lib/report/types";

const short = (a: string, n = 4) => (a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);

function host(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "");
    const text = u.hostname.replace(/^www\./, "") + path;
    return text.length > 46 ? `${text.slice(0, 44)}…` : text;
  } catch {
    return url;
  }
}

const READER: Record<string, string> = { firecrawl: "Firecrawl", fetch: "plain fetch", "chain metadata": "on-chain metadata link" };

function summary(report: Report): string {
  const { holds, contradicted, partly, unchecked } = report.counts;
  const parts: string[] = [];
  if (contradicted) parts.push(`${contradicted} contradicted by the chain`);
  if (partly) parts.push(`${partly} partly ${partly === 1 ? "holds" : "hold"}`);
  if (holds) parts.push(`${holds} ${holds === 1 ? "holds" : "hold"}`);
  if (unchecked) parts.push(`${unchecked} cannot be checked`);
  return parts.join(", ");
}

function Row({ claim, cluster, shown }: { claim: ReportClaim; cluster: string; shown: boolean }) {
  return (
    <article className={`claim r-${claim.result}${shown ? " in" : ""}`} data-claim={claim.type}>
      <div className="said">
        <h4>They said</h4>
        <blockquote>{claim.quote}</blockquote>
        <p className="where">
          {claim.label}, on{" "}
          <a href={claim.sourceUrl} target="_blank" rel="noreferrer nofollow">
            {host(claim.sourceUrl)}
          </a>
          {claim.sourceKind === "token description" ? " (the token's own description)" : ""}
        </p>
      </div>
      <div className="chain">
        <h4>The chain says</h4>
        <p className="result">{claim.resultLabel}</p>
        <p className="says">{claim.chainSays}</p>
        {claim.account ? (
          <dl className="read">
            <div>
              <dt>{claim.accountLabel}</dt>
              <dd>
                <a className="mono" href={claim.explorerUrl || "#"} target="_blank" rel="noreferrer">
                  {short(claim.account, 6)}
                </a>
              </dd>
            </div>
            <div>
              <dt>Value read</dt>
              <dd className="mono">{claim.rawValue}</dd>
            </div>
            <div>
              <dt>Slot</dt>
              <dd className="mono">
                {claim.slot.toLocaleString("en-GB")} ({cluster})
              </dd>
            </div>
          </dl>
        ) : null}
      </div>
    </article>
  );
}

export function ReportView({ report, revealed, children }: { report: Report; revealed?: number; children?: React.ReactNode }) {
  const cluster = report.cluster === "devnet" ? "devnet" : "mainnet";
  const count = revealed ?? report.claims.length;
  const test = DEMO_PROJECTS.find((p) => p.mint === report.token?.mint);
  const name = test
    ? `${test.name} (${test.symbol})`
    : report.token
      ? [report.token.name, report.token.symbol && report.token.symbol !== report.token.name ? `(${report.token.symbol})` : ""].filter(Boolean).join(" ")
      : "";
  return (
    <div className="report" data-report={report.id} data-status={report.status} data-reveal={revealed !== undefined ? "" : undefined}>
      <header className="report-head">
        <div>
          <h3>{name || (report.token ? "Token" : report.input.url ? host(report.input.url) : "Report")}</h3>
          <p className="report-sum">
            {report.status === "claims" ? `${report.claims.length} checkable ${report.claims.length === 1 ? "claim" : "claims"}: ${summary(report)}.` : report.statusText}
          </p>
        </div>
        <dl className="report-meta">
          {report.token ? (
            <div>
              <dt>Mint</dt>
              <dd>
                <a className="mono" href={report.token.explorerUrl} target="_blank" rel="noreferrer">
                  {short(report.token.mint, 6)}
                </a>
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Read at</dt>
            <dd className="mono">
              slot {report.slot?.toLocaleString("en-GB")}, {cluster}
            </dd>
          </div>
          {report.testToken ? (
            <div>
              <dt>Kind</dt>
              <dd>Test token on devnet, made by us</dd>
            </div>
          ) : null}
        </dl>
      </header>

      {report.notes.length > 0 ? <p className="report-note">{report.notes.join(" ")}</p> : null}

      {report.status === "claims" ? (
        <div className="claims">
          <div className="claims-head" aria-hidden>
            <span>They said</span>
            <span>The chain says</span>
          </div>
          {report.claims.map((c, i) => (
            <Row key={c.id} claim={c} cluster={cluster} shown={i < count} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <p className="empty-title">{report.status === "no_claims" ? "No checkable claims found" : report.status === "no_pages" ? "Nothing could be read" : "No token found"}</p>
          <p>
            {report.status === "no_claims"
              ? "This is not a clean result. The pages were read and make no promise that the chain can settle, so there is nothing to mark as holding."
              : report.statusText}
          </p>
        </div>
      )}

      {children}

      <footer className="report-foot">
        <p>
          <b>Pages read.</b>{" "}
          {report.sources.length === 0
            ? "None"
            : report.sources.map((s, i) => (
                <span key={s.url + i}>
                  {i > 0 ? "; " : ""}
                  <a href={s.url} target="_blank" rel="noreferrer nofollow">
                    {host(s.url)}
                  </a>{" "}
                  ({s.kind}, {READER[s.reader] || s.reader})
                </span>
              ))}
          .
        </p>
        <p>
          {report.claims.length > 0
            ? `${report.spotter === "model" ? "A language model pointed at each sentence." : "Fixed patterns pointed at each sentence."} Every quote was then cut from the page text by code, and every value was read by our server from a Solana node at the slot shown. `
            : ""}
          This is a record of what was said and what the chain shows. It is not advice.
        </p>
      </footer>
    </div>
  );
}
