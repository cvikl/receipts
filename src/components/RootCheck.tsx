"use client";

import { useState } from "react";

import { lookupRoot } from "@/lib/registry";
import { recomputeRoot } from "@/lib/report/leaves";
import type { Report } from "@/lib/report/types";

const short = (a: string, n = 6) => `${a.slice(0, n)}…${a.slice(-n)}`;

type State = { kind: "idle" } | { kind: "busy" } | { kind: "found"; root: string; edited: boolean; at: string } | { kind: "absent"; root: string; edited: boolean } | { kind: "error"; detail: string };

/** Recomputes the report's Merkle root in the browser and looks it up on Solana devnet. */
export function RootCheck({ report }: { report: Report }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const anchor = report.anchor;
  if (!anchor) {
    return report.anchorNote ? (
      <section className="rootbox">
        <h4>This report on Solana</h4>
        <p className="muted">{report.anchorNote}</p>
      </section>
    ) : null;
  }

  async function run(edited: boolean) {
    setState({ kind: "busy" });
    try {
      // "Edited" changes one word of the first quote, the way someone doctoring a report would.
      const claims = edited ? report.claims.map((c, i) => (i === 0 ? { ...c, quote: `${c.quote} (edited)` } : c)) : report.claims;
      const root = recomputeRoot({ ...report, claims });
      const res = await lookupRoot(anchor!.publisher, root);
      if (res.status === "found") setState({ kind: "found", root, edited, at: new Date(res.record.anchoredAt * 1000).toISOString().slice(0, 16).replace("T", " ") });
      else if (res.status === "absent") setState({ kind: "absent", root, edited });
      else setState({ kind: "error", detail: res.detail });
    } catch (err) {
      setState({ kind: "error", detail: err instanceof Error ? err.message : "The check could not run." });
    }
  }

  return (
    <section className="rootbox" data-rootbox>
      <h4>This report on Solana</h4>
      <p>
        The quote, claim type, chain value, account and slot of every row are hashed into one Merkle root, and the root is written to our program on Solana devnet. Change a quote, a result or a chain value and the root no longer matches.
      </p>
      <dl className="read">
        <div>
          <dt>Report root</dt>
          <dd className="mono">{short(report.root, 10)}</dd>
        </div>
        <div>
          <dt>Transaction</dt>
          <dd>
            <a className="mono" href={anchor.explorerTx} target="_blank" rel="noreferrer">
              {short(anchor.signature, 8)}
            </a>
          </dd>
        </div>
        <div>
          <dt>Record account</dt>
          <dd>
            <a className="mono" href={anchor.explorerAccount} target="_blank" rel="noreferrer">
              {short(anchor.account, 6)}
            </a>
          </dd>
        </div>
      </dl>
      <div className="row">
        <button className="btn small" onClick={() => run(false)} disabled={state.kind === "busy"} data-rootcheck>
          Check this report on devnet
        </button>
        <button className="btn small ghost" onClick={() => run(true)} disabled={state.kind === "busy"} data-rootcheck-edited>
          Change one word and check again
        </button>
      </div>
      <p className="rootres" aria-live="polite" data-rootres={state.kind}>
        {state.kind === "busy" ? "Recomputing the root in your browser and asking a devnet node…" : null}
        {state.kind === "found" ? (
          <span className="found">
            Found on chain. Your browser recomputed root {short(state.root, 8)} and the record written at {state.at} UTC is at that address. The report was not edited.
          </span>
        ) : null}
        {state.kind === "absent" ? (
          <span className="absent">
            {state.edited ? "With one word changed the root becomes " : "Recomputed root "}
            {short(state.root, 8)}. No record exists at that address, so {state.edited ? "the edited report does not pass" : "this report does not match what was written"}.
          </span>
        ) : null}
        {state.kind === "error" ? <span className="absent">The devnet node could not be reached ({state.detail.slice(0, 90)}). Try again.</span> : null}
      </p>
    </section>
  );
}
