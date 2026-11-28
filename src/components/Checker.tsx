"use client";

import { useEffect, useRef, useState } from "react";

import { ReportView } from "@/components/ReportView";
import { RootCheck } from "@/components/RootCheck";
import type { Report } from "@/lib/report/types";

const STEPS = ["Reading the project's pages…", "Cutting each promise out of the page text…", "Reading the accounts on Solana…", "Writing the report root to devnet…"];

export type Example = { label: string; input: string; id?: string };

export function Checker({ initial, examples, children }: { initial: Report | null; examples: Example[]; children?: React.ReactNode }) {
  const [value, setValue] = useState("");
  const [report, setReport] = useState<Report | null>(initial);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<number | undefined>(undefined);
  const windowRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 2600);
    return () => clearInterval(t);
  }, [busy]);

  // /?check=<link> runs a check straight away (used by the test project pages).
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("check");
    if (wanted) {
      setValue(wanted);
      run(wanted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Claims appear one by one: the words first, then the chain's answer.
  useEffect(() => {
    if (revealed === undefined || !report) return;
    if (revealed >= report.claims.length) return;
    const t = setTimeout(() => setRevealed((n) => (n === undefined ? n : n + 1)), 650);
    return () => clearTimeout(t);
  }, [revealed, report]);

  async function run(input: string) {
    const text = input.trim();
    if (!text || busy) return;
    setBusy(true);
    setStep(0);
    setError("");
    try {
      const res = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: text }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "The check could not be completed.");
      setReport(body as Report);
      setRevealed(0);
      window.history.replaceState(null, "", `/r/${(body as Report).id}`);
      windowRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The check could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="frame intro">
        {children}
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          run(value);
        }}
      >
        <label htmlFor="ask-input">Token address or project link</label>
        <div className="ask-row">
          <input id="ask-input" type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder="Paste a token address or a project link" value={value} onChange={(e) => setValue(e.target.value)} />
          <button className="btn" type="submit" disabled={busy || !value.trim()}>
            {busy ? "Checking…" : "Check the promises"}
          </button>
        </div>
        {examples.length > 0 ? (
          <div className="chips">
            <span className="chips-label">Try a real one:</span>
            {examples.map((ex) => (
              <button key={ex.label} type="button" className="chip" onClick={() => { setValue(ex.input); run(ex.input); }} disabled={busy}>
                {ex.label}
              </button>
            ))}
          </div>
        ) : null}
        <p className="ask-status" aria-live="polite">
          {busy ? STEPS[step] : error ? <span className="absent">{error}</span> : null}
        </p>
      </form>
      </section>

      {report ? (
        <section className="band">
          <article className="window" ref={windowRef} id="report">
            <div className="window-bar">
              <span className="dots" aria-hidden>
                <i />
                <i />
                <i />
              </span>
              <p className="caption">
                <a href={`/r/${report.id}`}>receipts.vantapointlabs.com/r/{report.id}</a>
              </p>
              <span />
            </div>
            <div className="window-body">
              <ReportView report={report} revealed={revealed}>
                <RootCheck key={report.id} report={report} />
              </ReportView>
            </div>
          </article>
        </section>
      ) : null}
    </>
  );
}
