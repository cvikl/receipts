"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Connection } from "@solana/web3.js";

import { AnswerText } from "@/components/AnswerText";
import { MerkleTree } from "@/components/MerkleTree";
import { loadLast, short } from "@/lib/client/storage";
import type { SourceDocument } from "@/lib/documents";
import { chunkDocument } from "@/lib/documents";
import { DEFAULT_SET, setForDocIds } from "@/lib/docsets";
import { EXAMPLE_RECEIPTS, exampleById } from "@/lib/examples";
import type { Receipt } from "@/lib/receipt";
import { checkOnChain, explorerAddress, explorerTx, rpcFor, type OnChainCheck } from "@/lib/solana";
import { verifyOffChain, type OffChainResult } from "@/lib/verify";

type Outcome = { off: OffChainResult; chain: OnChainCheck; rpcUrl: string; at: string };

function Mark({ ok, warn }: { ok: boolean; warn?: boolean }) {
  if (warn) return <span className="mark-warn">!</span>;
  return ok ? <span className="mark-ok">✓</span> : <span className="mark-bad">✗</span>;
}

/** Changes one fact in a cited passage, the way a quiet edit would: a period, an amount, or a word. */
function tamper(receipt: Receipt, docs: SourceDocument[]): SourceDocument[] {
  const s = receipt.sources[receipt.sources.length - 1];
  return docs.map((d) => {
    if (d.id !== s.docId) return d;
    const chunk = chunkDocument(d)[s.chunkIndex];
    if (!chunk) return d;
    let edited = chunk.text.replace(/\b(\d+)(?=\s*(days|hours|months))/, (n) => (n === "30" ? "60" : "30"));
    if (edited === chunk.text) edited = chunk.text.replace(/EUR ([\d,]+)/, "EUR 9,900");
    if (edited === chunk.text) edited = `${chunk.text} Unless agreed otherwise.`;
    return { ...d, text: d.text.replace(chunk.text, edited) };
  });
}

/** The untouched document set a shipped receipt was made over. */
function docsFor(r: Receipt): SourceDocument[] {
  return (setForDocIds(r.documents.map((d) => d.docId)) ?? DEFAULT_SET).documents;
}

export function VerifyClient() {
  const params = useSearchParams();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [original, setOriginal] = useState<SourceDocument[]>(DEFAULT_SET.documents);
  const [docs, setDocs] = useState<SourceDocument[]>(DEFAULT_SET.documents);
  const [active, setActive] = useState(0);
  const [paste, setPaste] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rpcOverride, setRpcOverride] = useState("");

  useEffect(() => {
    const id = params.get("id");
    const last = loadLast();
    if (last?.documents?.length) {
      setOriginal(last.documents);
      setDocs(last.documents);
    }
    if (id) {
      // The browser copy wins when it is the same receipt: a serverless host may not have the file any more.
      if (last?.receipt?.root.startsWith(id)) {
        setReceipt(last.receipt);
        return;
      }
      const example = exampleById(id);
      if (example) {
        const ds = docsFor(example);
        setOriginal(ds);
        setDocs(ds);
        setReceipt(example);
        return;
      }
      fetch(`/api/receipts/${id}`)
        .then((r) => r.json())
        .then((d: { receipt?: Receipt; error?: string }) => (d.receipt ? setReceipt(d.receipt) : setError(d.error ?? "receipt not found")))
        .catch((e) => setError(String(e)));
    } else if (last?.receipt) {
      setReceipt(last.receipt);
    }
  }, [params]);

  const rpcUrl = useMemo(() => {
    if (rpcOverride.trim()) return rpcOverride.trim();
    if (!receipt?.anchor) return rpcFor("devnet");
    return receipt.anchor.rpcUrl ?? rpcFor(receipt.anchor.cluster);
  }, [receipt, rpcOverride]);

  async function verify(withDocs = docs) {
    if (!receipt) return;
    setBusy(true);
    setError(null);
    try {
      const off = verifyOffChain(receipt, withDocs);
      const chain = await checkOnChain(receipt, off.recomputedRoot, new Connection(rpcUrl, "confirmed"));
      setOutcome({ off, chain, rpcUrl, at: new Date().toLocaleTimeString() });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function loadPasted(text: string) {
    try {
      const r = JSON.parse(text) as Receipt;
      if (r.format !== "prov-receipt/1") throw new Error("not a prov-receipt/1 file");
      setReceipt(r);
      setOutcome(null);
      setError(null);
    } catch (err) {
      setError(`Could not read receipt: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Example receipts were made over the untouched sample sets, so the matching set is loaded with them. */
  function loadExample(r: Receipt) {
    const ds = docsFor(r);
    setOriginal(ds);
    setDocs(ds);
    setActive(0);
    setReceipt(r);
    setOutcome(null);
    setError(null);
  }

  const verdict = (() => {
    if (!outcome) return null;
    const { off, chain } = outcome;
    if (off.ok && chain.status === "anchored") return { cls: "ok", big: "Valid", text: "Every cited source, the answer and the model match the record anchored on Solana." };
    if (off.ok && chain.status === "no-anchor") return { cls: "warn", big: "Not anchored", text: "The receipt is internally consistent, but it was never anchored on chain." };
    if (chain.status === "revoked") return { cls: "warn", big: "Revoked", text: "The publisher revoked this receipt on chain." };
    if (chain.status === "error") return { cls: "warn", big: "Chain unreachable", text: chain.detail };
    return { cls: "bad", big: "Tampered", text: off.problems[0] ?? chain.detail };
  })();

  const badLeaves = useMemo(() => {
    const set = new Set<number>();
    if (!outcome || !receipt) return set;
    receipt.leaves.forEach((l, i) => {
      if (l.kind === "source") {
        const n = Number(l.preimage.split("|")[1]);
        if (outcome.off.sources.find((s) => s.n === n)?.status !== "valid") set.add(i);
      }
      if (l.kind === "document") {
        const id = l.preimage.split("|")[1];
        if (outcome.off.documents.find((d) => d.docId === id)?.status !== "valid") set.add(i);
      }
      if (l.kind === "answer" && !outcome.off.answerOk) set.add(i);
      if (l.kind === "question" && !outcome.off.questionOk) set.add(i);
    });
    return set;
  }, [outcome, receipt]);

  const changed = (d: SourceDocument) => original.find((o) => o.id === d.id)?.text !== d.text;

  return (
    <main>
      <section className="hero">
        <h1>Check an answer against the chain.</h1>
        <p>
          Verification runs in your browser. It re-hashes the documents you hold, rebuilds the Merkle root, derives the receipt
          address from that root and reads it straight from a Solana RPC node. The server that wrote the answer is not trusted.
        </p>
      </section>

      {!receipt && (
        <section className="card">
          <div className="step">
            <span className="step-n">1</span>
            <h2>Load a receipt</h2>
          </div>
          <p className="muted small">Anchor an answer on the Ask page first, or paste a receipt JSON file here.</p>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{"format": "prov-receipt/1", ...}' style={{ minHeight: 160 }} />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn" onClick={() => loadPasted(paste)} disabled={!paste.trim()}>
              Load
            </button>
            <label className="btn ghost small">
              Open file
              <input
                type="file"
                accept="application/json,.json"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) loadPasted(await f.text());
                }}
              />
            </label>
          </div>
          {EXAMPLE_RECEIPTS.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div className="label">Or open a receipt that is already anchored on devnet</div>
              <div className="row" style={{ marginTop: 8 }}>
                {EXAMPLE_RECEIPTS.map((r) => (
                  <button key={r.root} className="btn ghost small" onClick={() => loadExample(r)} title={r.root}>
                    {r.question.length > 60 ? `${r.question.slice(0, 57)}…` : r.question}
                  </button>
                ))}
              </div>
            </div>
          )}
          {error && <p className="error">{error}</p>}
        </section>
      )}

      {receipt && (
        <div className="grid">
          <div>
            <section className="card">
              <div className="step">
                <span className="step-n">1</span>
                <h2>Receipt</h2>
                <span className="hint">
                  <button className="linkbtn" onClick={() => { setReceipt(null); setOutcome(null); }}>
                    load another
                  </button>
                </span>
              </div>
              <div className="label">Question</div>
              <p style={{ margin: "4px 0 12px" }}>{receipt.question}</p>
              <div className="label">Answer</div>
              <AnswerText text={receipt.answer} />
              <div className="label" style={{ marginTop: 14 }}>
                Merkle root
              </div>
              <div className="root">{receipt.root}</div>
              <dl className="kv">
                <dt>Model</dt>
                <dd className="mono">{receipt.model}</dd>
                <dt>Created</dt>
                <dd className="mono">{receipt.createdAt}</dd>
                <dt>Anchor</dt>
                <dd className="mono">
                  {receipt.anchor ? (
                    <a href={explorerTx(receipt.anchor.signature, receipt.anchor.cluster, receipt.anchor.rpcUrl)} target="_blank" rel="noreferrer">
                      {receipt.anchor.cluster} {receipt.anchor.mode} {short(receipt.anchor.signature, 10)}
                    </a>
                  ) : (
                    "not anchored"
                  )}
                </dd>
                <dt>RPC</dt>
                <dd>
                  <input type="text" className="mono" value={rpcOverride} placeholder={rpcUrl} onChange={(e) => setRpcOverride(e.target.value)} />
                </dd>
              </dl>
            </section>

            <section className="card">
              <div className="step">
                <span className="step-n">2</span>
                <h2>Documents you hold</h2>
              </div>
              <div className="tabs" role="tablist">
                {docs.map((d, i) => (
                  <button key={d.id} role="tab" aria-selected={i === active} className={`tab${changed(d) ? " changed" : ""}`} onClick={() => setActive(i)} title={d.title}>
                    {d.title}
                  </button>
                ))}
              </div>
              {docs[active] && (
                <textarea
                  value={docs[active].text}
                  onChange={(e) => setDocs((ds) => ds.map((d, i) => (i === active ? { ...d, text: e.target.value } : d)))}
                  spellCheck={false}
                  aria-label="Document text"
                />
              )}
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn" onClick={() => verify()} disabled={busy}>
                  {busy ? "Verifying…" : "Verify"}
                </button>
                <button
                  className="btn ghost small"
                  onClick={() => {
                    const t = tamper(receipt, docs);
                    setDocs(t);
                    const idx = t.findIndex((d, i) => d.text !== docs[i].text);
                    if (idx >= 0) setActive(idx);
                    verify(t);
                  }}
                  disabled={busy}
                >
                  Simulate a quiet edit
                </button>
                <button
                  className="btn ghost small"
                  onClick={() => {
                    setDocs(original);
                    verify(original);
                  }}
                  disabled={busy}
                >
                  Restore originals
                </button>
              </div>
            </section>
          </div>

          <div>
            <section className="card">
              <div className="step">
                <span className="step-n">3</span>
                <h2>Result</h2>
                {outcome && <span className="hint">checked {outcome.at}</span>}
              </div>
              {!outcome && <p className="muted">Press Verify to re-hash the documents and read the on-chain record.</p>}
              {error && <p className="error">{error}</p>}
              {outcome && verdict && (
                <>
                  <div className={`verdict ${verdict.cls}`}>
                    <div className="big">{verdict.big}</div>
                    <div className="small">{verdict.text}</div>
                  </div>
                  <ul className="checks">
                    <li>
                      <Mark ok={outcome.off.answerOk && outcome.off.questionOk} />
                      <span>Question and answer text match their hashes</span>
                    </li>
                    {outcome.off.sources.map((s) => (
                      <li key={s.n}>
                        <Mark ok={s.status === "valid"} />
                        <span>
                          Source [{s.n}] {s.docId}, paragraph {s.chunkIndex + 1}:{" "}
                          <b>{s.status === "valid" ? "unchanged" : s.status === "missing" ? "document missing" : "changed"}</b>
                          {s.foundAtIndex !== undefined && <span className="muted"> (original text now at paragraph {s.foundAtIndex + 1})</span>}
                          {s.status === "tampered" && s.text && s.foundAtIndex === undefined && (
                            <span className="nowreads">now reads: “{s.text.length > 220 ? `${s.text.slice(0, 220)}…` : s.text}”</span>
                          )}
                          <br />
                          <span className="mono faint">
                            expected {short(s.expectedHash)}
                            {s.actualHash && s.actualHash !== s.expectedHash ? `, found ${short(s.actualHash)}` : ""}
                          </span>
                        </span>
                      </li>
                    ))}
                    {outcome.off.documents.map((d) => (
                      <li key={d.docId}>
                        <Mark ok={d.status === "valid"} />
                        <span>
                          Document version {d.title}: <b>{d.status === "valid" ? "same as cited" : d.status === "missing" ? "missing" : "edited since"}</b>
                        </span>
                      </li>
                    ))}
                    <li>
                      <Mark ok={outcome.off.rootOk} />
                      <span>
                        Recomputed Merkle root {outcome.off.rootOk ? "equals" : "differs from"} the receipt root
                        <br />
                        <span className="mono faint">{outcome.off.recomputedRoot}</span>
                      </span>
                    </li>
                    <li>
                      <Mark ok={outcome.chain.status === "anchored"} warn={outcome.chain.status === "no-anchor" || outcome.chain.status === "error"} />
                      <span>
                        On-chain record ({receipt.anchor?.cluster ?? "none"}): <b>{outcome.chain.status}</b>
                        <br />
                        <span className="small muted">{outcome.chain.detail}</span>
                        {outcome.chain.account && (
                          <span className="mono faint">
                            <br />
                            slot {outcome.chain.account.slot}, anchored {new Date(outcome.chain.account.anchoredAt * 1000).toISOString()}, model{" "}
                            {outcome.chain.account.modelId}
                          </span>
                        )}
                        {receipt.anchor?.receiptAccount && (
                          <>
                            <br />
                            <a className="small" href={explorerAddress(receipt.anchor.receiptAccount, receipt.anchor.cluster, receipt.anchor.rpcUrl)} target="_blank" rel="noreferrer">
                              View receipt account in Solana Explorer
                            </a>
                          </>
                        )}
                      </span>
                    </li>
                  </ul>
                  <div className="label" style={{ marginTop: 16 }}>
                    Merkle tree (red: leaves that no longer match)
                  </div>
                  <div className="tree-wrap"><MerkleTree leaves={receipt.leaves} badLeaves={badLeaves} /></div>
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
