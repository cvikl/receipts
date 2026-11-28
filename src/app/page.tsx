"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Connection } from "@solana/web3.js";

import { MerkleTree } from "@/components/MerkleTree";
import { Workspace } from "@/components/Workspace";
import bench from "@/lib/bench-results.json";
import { DOCUMENT_SETS } from "@/lib/docsets";
import type { Receipt } from "@/lib/receipt";
import recorded from "@/lib/recorded-run.json";
import { checkOnChain, rpcFor } from "@/lib/solana";
import { verifyOffChain } from "@/lib/verify";

const REPO = "https://github.com/cvikl/receipts";
const run = recorded as unknown as {
  recordedAt: string;
  set: string;
  receipt: Receipt;
  explorer: { tx: string; account: string; program: string };
  clean: { status: string; slot: number; root: string };
  tampered: { edit: { docId: string; from: string; to: string }; root: string; address: string; status: string };
};
const receipt = run.receipt;
const anchor = receipt.anchor!;
const set = DOCUMENT_SETS.find((s) => s.id === run.set)!;
const cited = set.documents.find((d) => d.id === run.tampered.edit.docId)!;
const tamperedDocs = set.documents.map((d) => (d.id === cited.id ? { ...d, text: d.text.replace(run.tampered.edit.from, run.tampered.edit.to) } : d));

/** The sentence around the edited words, cut at word boundaries. */
function excerpt(text: string, needle: string): [string, string, string] {
  const i = text.indexOf(needle);
  const start = Math.max(0, text.lastIndexOf(" ", Math.max(0, i - 70)));
  const endAt = text.indexOf(" ", i + needle.length + 78);
  const end = endAt < 0 ? text.length : endAt;
  return [`${start > 0 ? "… " : ""}${text.slice(start, i).trimStart()}`, needle, `${text.slice(i + needle.length, end)}${end < text.length ? " …" : ""}`];
}
const before = excerpt(cited.text, run.tampered.edit.from);
const after = excerpt(tamperedDocs.find((d) => d.id === cited.id)!.text, run.tampered.edit.to);
const firstLine = receipt.answer.split("\n")[0].replace(/\s*\[\d+\]$/, "");
const answerShort = firstLine.length > 190 ? `${firstLine.slice(0, firstLine.lastIndexOf(" ", 186))} …"` : firstLine;
const cut = (s: string, n = 6) => `${s.slice(0, n)}…${s.slice(-4)}`;

const STEPS = [
  "A question over five articles of the GDPR.",
  "The answer quotes Article 33 and cites it.",
  "The cited passages are hashed into one root, anchored on Solana.",
  "Later, re-hash the article: same root, same address. Valid.",
  "Now someone changes 72 hours to 96.",
  "New root, new address, nothing there. Tampered.",
];
const IDLE = STEPS.length;

type Live = { left: string; right: string; at: string } | { error: string } | null;

export default function Home() {
  const [step, setStep] = useState(IDLE);
  const [live, setLive] = useState<Live>(null);
  const [checking, setChecking] = useState(false);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workspace = useRef<HTMLDivElement | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  function replay() {
    if (timer.current) clearTimeout(timer.current);
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tick = (n: number) => {
      setStep(n);
      if (n < IDLE) timer.current = setTimeout(() => tick(n + 1), reduced ? 900 : n === IDLE - 1 ? 2600 : 2000);
    };
    tick(0);
  }

  /** Reads devnet from the browser, now, for both copies. Nothing is taken from the recording. */
  async function checkNow() {
    setChecking(true);
    try {
      const connection = new Connection(rpcFor("devnet"), "confirmed");
      const good = verifyOffChain(receipt, set.documents);
      const bad = verifyOffChain(receipt, tamperedDocs);
      const [l, r] = await Promise.all([checkOnChain(receipt, good.recomputedRoot, connection), checkOnChain(receipt, bad.recomputedRoot, connection)]);
      if (l.status === "error" || r.status === "error") setLive({ error: l.status === "error" ? l.detail : r.detail });
      else setLive({ left: l.status, right: r.status, at: new Date().toLocaleTimeString() });
    } catch (err) {
      setLive({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      setChecking(false);
    }
  }

  function runLive() {
    setOpen(true);
    setTimeout(() => workspace.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  const playing = step < IDLE;
  const on = (n: number) => (step >= n ? "on" : "off");
  const tp = bench.tampered;
  const hm = bench.harmless;

  return (
    <main>
      <section className="pitch">
        <h1>Every AI answer gets a receipt on Solana that proves which passages it was drawn from, so a lawyer or auditor can check it later.</h1>
        <div className="actions">
          <button className="btn accent" onClick={replay}>
            {playing ? "Replaying…" : "Replay a real run"}
          </button>
          <button className="btn ghost" onClick={runLive}>
            Run it live
          </button>
          <p className="narration" aria-live="polite">
            {playing ? STEPS[step] : "Recorded on Solana devnet. Every id below is real and opens in the explorer."}
          </p>
        </div>
      </section>

      <section className={`stage${playing ? " playing" : ""}`} aria-label="One recorded run">
        <div className="stage-top">
          <div className={`cell ${on(0)}`}>
            <span className="tag">Question</span>
            <p>{receipt.question}</p>
          </div>
          <div className={`cell ${on(1)}`}>
            <span className="tag">Answer, with its source</span>
            <p>
              {answerShort} <span className="cite">1</span>
            </p>
          </div>
          <div className={`cell chain ${on(2)}`}>
            <span className="tag">
              <i className="sol" aria-hidden /> Anchored on Solana devnet
            </span>
            <p className="mono">
              root {cut(receipt.root, 8)}
              <br />
              <a href={run.explorer.tx} target="_blank" rel="noreferrer">
                transaction {cut(anchor.signature, 8)}
              </a>
            </p>
          </div>
        </div>

        <div className="stage-panes">
          <div className={`pane ok ${on(3)}`}>
            <h2>The article as cited</h2>
            <blockquote>
              {before[0]}
              <mark>{before[1]}</mark>
              {before[2]}
            </blockquote>
            <dl>
              <dt>Root</dt>
              <dd className="mono">{cut(run.clean.root, 10)}</dd>
              <dt>Address</dt>
              <dd className="mono">
                <a href={run.explorer.account} target="_blank" rel="noreferrer">
                  {cut(anchor.receiptAccount!, 8)}
                </a>
              </dd>
            </dl>
            <p className="result">
              <b>Valid</b> account found, record matches
            </p>
          </div>
          <div className={`pane bad ${on(4)}`}>
            <h2>One number changed</h2>
            <blockquote>
              {after[0]}
              <mark>{after[1]}</mark>
              {after[2]}
            </blockquote>
            <dl className={on(5)}>
              <dt>Root</dt>
              <dd className="mono">{cut(run.tampered.root, 10)}</dd>
              <dt>Address</dt>
              <dd className="mono">
                <a href={`https://explorer.solana.com/address/${run.tampered.address}?cluster=devnet`} target="_blank" rel="noreferrer">
                  {cut(run.tampered.address, 8)}
                </a>
              </dd>
            </dl>
            <p className={`result ${on(5)}`}>
              <b>Tampered</b> no account at that address
            </p>
          </div>
        </div>

        <div className="stage-foot">
          <button className="linkbtn" onClick={checkNow} disabled={checking}>
            {checking ? "Reading devnet…" : "Check both copies against devnet now"}
          </button>
          {live && "error" in live && <span className="live bad">Devnet did not answer: {live.error}. Try again.</span>}
          {live && "left" in live && (
            <span className="live">
              {live.at}: left copy <b>{live.left === "anchored" ? "found on chain" : live.left}</b>, right copy{" "}
              <b>{live.right === "not-found" ? "not on chain" : live.right}</b>. Read by your browser from a Solana RPC node.
            </span>
          )}
        </div>
      </section>

      <section className="proof" aria-label="Measured result">
        <div>
          <strong>
            {tp.rejected} of {tp.total}
          </strong>
          tampered copies rejected
        </div>
        <div>
          <strong>{tp.falsePasses}</strong>
          false passes
        </div>
        <div>
          <strong>
            {hm.valid} of {hm.total}
          </strong>
          harmless changes still valid
        </div>
        <p>
          Seeded benchmark over {bench.sets[0].documents} real GDPR articles and an invented contract pack: {bench.byKind.filter((k) => k.group === "tampered").length} kinds
          of edit, from one digit to a forged receipt. Rerun it: <code>npm run bench</code>.{" "}
          <a href={`${REPO}/blob/HEAD/src/lib/bench.ts`} target="_blank" rel="noreferrer">
            Read the cases
          </a>
        </p>
      </section>

      <section className="judge" aria-label="For the judge">
        <h2>For the judge, three clicks</h2>
        <ol>
          <li>
            <button className="linkbtn" onClick={replay}>
              Replay a real run
            </button>
            <span>One answer, its receipt, then the same check on an edited copy.</span>
          </li>
          <li>
            <a href={run.explorer.tx} target="_blank" rel="noreferrer">
              Open the transaction
            </a>
            <span>The anchoring call to our program, in Solana Explorer.</span>
          </li>
          <li>
            <Link href={`/verify?id=${receipt.root.slice(0, 16)}`}>Change a word yourself</Link>
            <span>Edit the article in the verifier and watch the verdict flip.</span>
          </li>
        </ol>
      </section>

      {open && (
        <section ref={workspace} className="live-run" aria-label="Run it live">
          <h2>Run it live</h2>
          <p className="muted">Your documents, your question. The answer gets a receipt, and the receipt is anchored on devnet while you watch.</p>
          <Workspace />
        </section>
      )}

      <section className="explain">
        <div>
          <h2>What goes into a receipt</h2>
          <p className="muted">
            One leaf for the question, the answer and the model, one per cited document and one per cited passage. The {receipt.leaves.length} leaves of the
            recorded run fold into the root that is on chain.
          </p>
          <div className="tree-wrap">
            <MerkleTree leaves={receipt.leaves} />
          </div>
        </div>
        <div>
          <h2>
            <i className="sol" aria-hidden /> Built on Solana
          </h2>
          <ul className="built">
            <li>
              <b>An Anchor program</b> with two instructions, <code>anchor_receipt</code> and <code>revoke_receipt</code>.{" "}
              <a href={`${REPO}/blob/HEAD/programs/provenance_registry/src/lib.rs`} target="_blank" rel="noreferrer">
                Source
              </a>
              ,{" "}
              <a href={run.explorer.program} target="_blank" rel="noreferrer">
                live on devnet
              </a>
            </li>
            <li>
              <b>Program derived addresses</b>: the account lives at <code>["receipt", publisher, root]</code>, so the content itself is the lookup key. An
              edited document leads to an empty address.
            </li>
            <li>
              <b>Verification over plain RPC</b>: the browser calls <code>getAccountInfo</code> on a public node. Our server is not asked.
            </li>
            <li>
              <b>Memo program</b> as a fallback where the registry is not deployed.
            </li>
          </ul>
        </div>
      </section>

      <section className="limits">
        <h2>Limits</h2>
        <p>
          A receipt proves that an answer cited these exact passages and that they have not changed since. It does not prove the answer is right, or that the
          model used the passages rather than only citing them. The benchmark checks the hashing and the lookup rule offline; the recorded run and the button
          above are the same check against the live program. This is a hackathon build on devnet, with a single publisher key and no audit.
        </p>
        <h2>Team</h2>
        <p>
          Timotej Cvikl, University of Ljubljana: computer science, software engineering. Bernard Liu, University of Cambridge: IP and technology governance.
        </p>
      </section>
    </main>
  );
}
