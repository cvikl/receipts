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

/** The words that differ between the two versions of the edit, with what both share on each side. */
function changed(from: string, to: string): { lead: string; a: string; b: string } {
  const x = from.split(" ");
  const y = to.split(" ");
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  let tail = 0;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  const lead = x.slice(0, head).join(" ");
  return { lead: lead ? `${lead} ` : "", a: x.slice(head, x.length - tail).join(" "), b: y.slice(head, y.length - tail).join(" ") };
}
/** The clause around the changed words, cut at word boundaries. */
function excerpt(text: string, at: number, needle: string): [string, string, string] {
  const start = Math.max(0, text.lastIndexOf(" ", Math.max(0, at - 58)));
  const endAt = text.indexOf(" ", at + needle.length + 46);
  const end = endAt < 0 ? text.length : endAt;
  return [`${start > 0 ? "… " : ""}${text.slice(start, at).trimStart()}`, needle, `${text.slice(at + needle.length, end)}${end < text.length ? " …" : ""}`];
}
const diff = changed(run.tampered.edit.from, run.tampered.edit.to);
const editAt = cited.text.indexOf(run.tampered.edit.from) + diff.lead.length;
const before = excerpt(cited.text, editAt, diff.a);
const after = excerpt(tamperedDocs.find((d) => d.id === cited.id)!.text, editAt, diff.b);
const firstLine = receipt.answer.split("\n")[0].replace(/\s*\[\d+\]$/, "");
const answerShort = firstLine.length > 150 ? `${firstLine.slice(0, firstLine.lastIndexOf(" ", 146))} …"` : firstLine;
const cut = (s: string, n = 6) => `${s.slice(0, n)}…${s.slice(-4)}`;
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");
/** Fixed UTC wording, the same on the server and in the browser. */
function utc(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}
function utcClock(d: Date): string {
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} UTC`;
}
const anchoredAt = utc(anchor.anchoredAt ?? run.recordedAt);

const STEPS = [
  "A question about the GDPR.",
  "The answer quotes Article 33.",
  "One hash of it all goes on Solana.",
  "Later: same text, same address. Valid.",
  "Someone changes 72 hours to 96.",
  "New text, empty address. Tampered.",
];
const IDLE = STEPS.length;

const tamperedKinds = bench.byKind.filter((k) => k.group === "tampered");
const harmlessKinds = bench.byKind.filter((k) => k.group === "harmless");

/** Solana's logomark, used where the page reads from or writes to Solana. */
function SolanaMark({ id }: { id: string }) {
  return (
    <svg className="sol-mark" viewBox="0 0 397.7 311.7" role="img" aria-label="Solana">
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="360.9" y1="-37.5" x2="141.2" y2="383.3">
          <stop offset="0" stopColor="#00FFA3" />
          <stop offset="1" stopColor="#DC1FFF" />
        </linearGradient>
      </defs>
      <g fill={`url(#${id})`}>
        <path d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z" />
        <path d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z" />
        <path d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z" />
      </g>
    </svg>
  );
}

type Live = { left: string; right: string; at: string } | { error: string } | null;

export default function Home() {
  const [step, setStep] = useState(IDLE);
  const [live, setLive] = useState<Live>(null);
  const [checking, setChecking] = useState(false);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stage = useRef<HTMLElement | null>(null);
  const workspace = useRef<HTMLDivElement | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  function replay() {
    if (timer.current) clearTimeout(timer.current);
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stage.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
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
      else setLive({ left: l.status, right: r.status, at: utcClock(new Date()) });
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
    <main className="home">
      <div className="notice">
        <span className="tagpill">Dev3pack</span>
        <a href={run.explorer.program} target="_blank" rel="noreferrer">
          <SolanaMark id="sol-a" />
          The program on Solana
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="m6 3.5 4.5 4.5L6 12.5" />
          </svg>
        </a>
      </div>

      <section className="frame intro">
        <h1>
          Every AI answer gets a receipt. <br />
          Anyone can check it on Solana.
        </h1>
        <p className="lede">For lawyers and auditors: proof of the exact passages an answer cited.</p>
        <div className="actions">
          <button className="btn primary" onClick={replay}>
            <svg viewBox="0 0 16 16" aria-hidden>
              <path d="M4.5 2.8v10.4L13 8z" />
            </svg>
            {playing ? "Replaying" : "Replay a real run"}
          </button>
          <button className="btn ghost" onClick={runLive}>
            Try your own question
          </button>
        </div>
      </section>

      <section className="band" aria-label="One recorded run">
        <article ref={stage} className={`window stage${playing ? " playing" : ""}`}>
          <div className="window-bar">
            <span className="dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <p className={`caption${playing ? " live" : ""}`} aria-live="polite">
              {playing ? STEPS[step] : "Change one word in a source and the check fails."}
            </p>
          </div>

          <div className="window-body">
            <header className={`receipt-head ${on(2)}`}>
              <div className="receipt-title">
                <h2>Receipt</h2>
                <span className="kv-inline">
                  <abbr>Merkle root</abbr>
                  <span className="mono">{cut(receipt.root, 8)}</span>
                </span>
              </div>
              <dl className="receipt-meta">
                <div>
                  <dt>Anchored</dt>
                  <dd>{anchoredAt}</dd>
                </div>
                <div>
                  <dt>Slot</dt>
                  <dd className="mono">{grouped(run.clean.slot)}</dd>
                </div>
                <div>
                  <dt>Answerer</dt>
                  <dd className="mono">{receipt.model}</dd>
                </div>
                <div>
                  <dt>Transaction</dt>
                  <dd className="mono">
                    <a href={run.explorer.tx} target="_blank" rel="noreferrer">
                      {cut(anchor.signature, 8)}
                    </a>
                  </dd>
                </div>
              </dl>
              <span className={`stamp${playing && step === 2 ? " press" : ""}`}>
                <SolanaMark id="sol-b" />
                On Solana devnet
              </span>
            </header>

            <div className="qa">
              <div className={on(0)}>
                <h3>Question</h3>
                <p>{receipt.question}</p>
              </div>
              <div className={on(1)}>
                <h3>Answer, with its source</h3>
                <p>
                  {answerShort} <span className="cite">1</span>
                </p>
              </div>
            </div>

            <div className="panes">
              <section className={`pane ok ${on(3)}`}>
                <h3>The article as cited</h3>
                <blockquote>
                  {before[0]}
                  <mark>{before[1]}</mark>
                  {before[2]}
                </blockquote>
                <dl className="rows">
                  <div>
                    <dt>Merkle root</dt>
                    <dd className="mono">{cut(run.clean.root, 8)}</dd>
                  </div>
                  <div>
                    <dt>Receipt account</dt>
                    <dd className="mono">
                      <a href={run.explorer.account} target="_blank" rel="noreferrer">
                        {cut(anchor.receiptAccount!, 8)}
                      </a>
                    </dd>
                  </div>
                </dl>
                <p className="verdict-line">
                  <b>Valid</b> account found, record matches
                </p>
              </section>
              <section className={`pane bad ${on(4)}`}>
                <h3>One number changed</h3>
                <blockquote>
                  {after[0]}
                  <mark>{after[1]}</mark>
                  {after[2]}
                </blockquote>
                <dl className={`rows ${on(5)}`}>
                  <div>
                    <dt>Merkle root</dt>
                    <dd className="mono">{cut(run.tampered.root, 8)}</dd>
                  </div>
                  <div>
                    <dt>Receipt account</dt>
                    <dd className="mono">
                      <a href={`https://explorer.solana.com/address/${run.tampered.address}?cluster=devnet`} target="_blank" rel="noreferrer">
                        {cut(run.tampered.address, 8)}
                      </a>
                    </dd>
                  </div>
                </dl>
                <p className={`verdict-line ${on(5)}`}>
                  <b>Tampered</b> no account at that address
                </p>
              </section>
            </div>

            <footer className="window-foot">
              <button className="btn small" onClick={checkNow} disabled={checking}>
                {checking ? "Reading devnet" : "Check both on devnet now"}
              </button>
              {!live && <span className="live idle">Asked from your browser, not our server.</span>}
              {live && "error" in live && <span className="live bad">Devnet did not answer: {live.error}. Try again.</span>}
              {live && "left" in live && (
                <span className="live">
                  Checked {live.at}: cited copy <b className="found">{live.left === "anchored" ? "found on chain" : live.left}</b>, edited copy{" "}
                  <b className="absent">{live.right === "not-found" ? "not on chain" : live.right}</b>.
                </span>
              )}
            </footer>
          </div>
        </article>
      </section>

      <section className="frame stats" aria-label="Measured result">
        <dl>
          <div>
            <dd>
              {grouped(tp.rejected)}
              <small>of {grouped(tp.total)}</small>
            </dd>
            <dt>tampered copies rejected</dt>
          </div>
          <div>
            <dd>
              {hm.valid}
              <small>of {hm.total}</small>
            </dd>
            <dt>harmless changes still valid</dt>
          </div>
          <div>
            <dd>{tamperedKinds.length}</dd>
            <dt>kinds of tampering tried</dt>
          </div>
          <div>
            <dd>{bench.receipts}</dd>
            <dt>receipts tested</dt>
          </div>
        </dl>
        <p className="source-line">
          Seeded benchmark over {bench.sets[0].documents} real GDPR articles and an invented contract pack. Rerun it with <code>npm run bench</code>.{" "}
          <a href={`${REPO}/blob/HEAD/src/lib/bench.ts`} target="_blank" rel="noreferrer">
            Read the cases
          </a>
        </p>
      </section>

      {open && (
        <section ref={workspace} className="frame sec live-run" aria-label="Try your own question">
          <header className="sec-head">
            <h2>Try your own question</h2>
            <p>Your documents, your question. The answer gets a receipt, anchored on devnet while you watch.</p>
          </header>
          <Workspace />
        </section>
      )}

      <section className="frame sec" aria-label="For the judge">
        <header className="sec-head">
          <h2>Three clicks for a judge</h2>
        </header>
        <ol className="clicks">
          <li>
            <button className="click-title" onClick={replay}>
              Replay a real run
            </button>
            <span>The receipt, then the same check on an edited copy.</span>
          </li>
          <li>
            <a className="click-title" href={run.explorer.tx} target="_blank" rel="noreferrer">
              Open the transaction
            </a>
            <span>Our program&apos;s call, in Solana Explorer.</span>
          </li>
          <li>
            <Link className="click-title" href={`/verify?id=${receipt.root.slice(0, 16)}`}>
              Change a word yourself
            </Link>
            <span>Edit the article, watch the verdict flip.</span>
          </li>
        </ol>
      </section>

      <section className="frame sec" aria-label="How a receipt is made">
        <header className="sec-head">
          <h2>How a receipt is made</h2>
          <p>The address of a receipt is derived from its content, so an edited document leads to an empty address.</p>
        </header>
        <div className="duo code-right">
          <figure className="plate">
            <figcaption>The {receipt.leaves.length} leaves of the recorded run</figcaption>
            <div className="tree-wrap">
              <MerkleTree leaves={receipt.leaves} />
            </div>
          </figure>
          <figure className="plate">
            <figcaption>Where it lives on Solana</figcaption>
            <div className="code">
              <div className="code-file" title="programs/provenance_registry/src/instructions/anchor_receipt.rs">
                instructions/anchor_receipt.rs
              </div>
              <pre>
                <code>
                  {`#[account(
    init,
    payer = authority,
    space = 8 + Receipt::INIT_SPACE,
`}
                  <b>{`seeds = [RECEIPT_SEED, authority.key().as_ref(), args.root.as_ref()],`}</b>
                  {`    bump
)]
pub receipt: Account<'info, Receipt>,`}
                </code>
              </pre>
            </div>
            <p>
              <a href={`${REPO}/blob/HEAD/programs/provenance_registry/src/lib.rs`} target="_blank" rel="noreferrer">
                Program source
              </a>
              <a href={run.explorer.program} target="_blank" rel="noreferrer">
                Live on devnet
              </a>
            </p>
          </figure>
        </div>
      </section>

      <section className="frame sec" aria-label="Benchmark by kind of change">
        <header className="sec-head">
          <h2>
            {tamperedKinds.length} kinds of tampering, {harmlessKinds.length} harmless changes
          </h2>
        </header>
        <div className="duo wide-left">
          <figure className="plate">
            <figcaption>Must be rejected</figcaption>
            <ul className="kinds two">
              {tamperedKinds.map((k) => (
                <li key={k.kind}>
                  <span>{k.kind}</span>
                  <b>
                    {k.correct} / {k.total}
                  </b>
                </li>
              ))}
            </ul>
          </figure>
          <figure className="plate">
            <figcaption>Must stay valid</figcaption>
            <ul className="kinds">
              {harmlessKinds.map((k) => (
                <li key={k.kind}>
                  <span>{k.kind}</span>
                  <b>
                    {k.correct} / {k.total}
                  </b>
                </li>
              ))}
            </ul>
          </figure>
        </div>
      </section>

      <section className="frame sec" aria-label="Built on Solana">
        <header className="sec-head">
          <h2>
            <SolanaMark id="sol-c" />
            What Solana does here
          </h2>
        </header>
        <dl className="spec">
          <div>
            <dt>Program</dt>
            <dd>
              An Anchor program: <code>anchor_receipt</code>, <code>revoke_receipt</code>.
            </dd>
            <dd className="mono">
              <a href={run.explorer.program} target="_blank" rel="noreferrer">
                {cut(anchor.programId!, 8)}
              </a>
            </dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>
              The PDA of <code>[&quot;receipt&quot;, publisher, root]</code>: the content is the lookup key.
            </dd>
            <dd className="mono">
              <a href={run.explorer.account} target="_blank" rel="noreferrer">
                {cut(anchor.receiptAccount!, 8)}
              </a>
            </dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>
              <code>getAccountInfo</code> from the browser, on a public RPC node.
            </dd>
            <dd className="mono">
              <a href={`${REPO}/blob/HEAD/src/lib/solana.ts`} target="_blank" rel="noreferrer">
                solana.ts
              </a>
            </dd>
          </div>
          <div>
            <dt>Fallback</dt>
            <dd>The Memo program, on clusters without our program.</dd>
            <dd className="mono" />
          </div>
        </dl>
      </section>

      <section className="frame sec ends">
        <div>
          <h2>Limits</h2>
          <dl className="limits">
            <div>
              <dt>Proves</dt>
              <dd>The answer cited these exact passages, unchanged since.</dd>
            </div>
            <div>
              <dt>Does not prove</dt>
              <dd>That the answer is right, or that the model used them.</dd>
            </div>
            <div>
              <dt>Demo answers</dt>
              <dd>A fixed extractive answerer, so anyone can rerun it without a key. A language model plugs in the same way.</dd>
            </div>
            <div>
              <dt>Build</dt>
              <dd>Devnet, one publisher key, no audit. The benchmark runs offline.</dd>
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
