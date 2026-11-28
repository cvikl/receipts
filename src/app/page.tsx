"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";

import { AnswerText } from "@/components/AnswerText";
import { MerkleTree } from "@/components/MerkleTree";
import { StatusPills, type Status } from "@/components/StatusPills";
import { download, loadLast, saveLast, short } from "@/lib/client/storage";
import { chunkDocument, slugify, type SourceDocument } from "@/lib/documents";
import type { AnchorInfo, Receipt } from "@/lib/receipt";
import { sourceProof } from "@/lib/receipt";
import { SAMPLE_DOCUMENTS, SAMPLE_QUESTIONS } from "@/lib/samples";
import { PROGRAM_ID, anchorReceiptInstruction, explorerAddress, explorerTx, receiptPda, rpcFor } from "@/lib/solana";

type AnswerResponse = { answer: string; note?: string; receipt: Receipt | null; error?: string };

type InjectedWallet = {
  isPhantom?: boolean;
  publicKey?: { toBase58(): string } | null;
  connect(): Promise<{ publicKey: { toBase58(): string } }>;
  signAndSendTransaction(tx: Transaction): Promise<{ signature: string }>;
};

function injectedWallet(): InjectedWallet | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { phantom?: { solana?: InjectedWallet }; solana?: InjectedWallet };
  return w.phantom?.solana ?? w.solana ?? null;
}

export default function AskPage() {
  const [docs, setDocs] = useState<SourceDocument[]>(SAMPLE_DOCUMENTS);
  const [active, setActive] = useState(0);
  const [question, setQuestion] = useState(SAMPLE_QUESTIONS[0]);
  const [busy, setBusy] = useState<"answer" | "anchor" | null>(null);
  const [result, setResult] = useState<AnswerResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [hasWallet, setHasWallet] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const refreshStatus = () =>
    fetch("/api/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));

  useEffect(() => {
    refreshStatus();
    setHasWallet(Boolean(injectedWallet()));
    const last = loadLast();
    if (last?.documents?.length) setDocs(last.documents);
  }, []);

  const receipt = result?.receipt ?? null;
  const chunksById = useMemo(() => new Map(docs.map((d) => [d.id, chunkDocument(d)])), [docs]);
  const edited = (d: SourceDocument) => {
    const original = SAMPLE_DOCUMENTS.find((s) => s.id === d.id);
    return original ? original.text !== d.text : false;
  };

  async function ask(q = question) {
    setBusy("answer");
    setError(null);
    setResult(null);
    setSavedId(null);
    try {
      const res = await fetch("/api/answer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, documents: docs }),
      });
      const data = (await res.json()) as AnswerResponse;
      if (!res.ok) throw new Error(data.error ?? `request failed (${res.status})`);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function remember(anchored: Receipt) {
    setResult((r) => (r ? { ...r, receipt: anchored } : r));
    saveLast({ receipt: anchored, documents: docs });
  }

  async function anchorWithServerKey() {
    if (!receipt) return;
    setBusy("anchor");
    setError(null);
    try {
      const res = await fetch("/api/anchor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ receipt, documents: docs }),
      });
      const data = (await res.json()) as { receipt?: Receipt; id?: string; error?: string };
      if (!res.ok || !data.receipt) throw new Error(data.error ?? `anchoring failed (${res.status})`);
      remember(data.receipt);
      setSavedId(data.id ?? null);
      refreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  /** Anchors from the user's own wallet (Phantom or any injected Solana wallet set to devnet). */
  async function anchorWithWallet() {
    const wallet = injectedWallet();
    if (!receipt || !wallet) return;
    setBusy("anchor");
    setError(null);
    try {
      const cluster = status?.chain.cluster === "localnet" ? "localnet" : "devnet";
      const rpcUrl = status?.chain.rpcUrl ?? rpcFor(cluster);
      const connection = new Connection(rpcUrl, "confirmed");
      const { publicKey } = await wallet.connect();
      const authority = new PublicKey(publicKey.toBase58());
      const program = await connection.getAccountInfo(PROGRAM_ID);
      if (!program?.executable) throw new Error(`The registry program is not deployed on ${cluster} yet. Use the demo key (memo mode) instead.`);
      const tx = new Transaction().add(anchorReceiptInstruction(receipt, authority));
      tx.feePayer = authority;
      tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
      const { signature } = await wallet.signAndSendTransaction(tx);
      await connection.confirmTransaction(signature, "confirmed");
      const anchor: AnchorInfo = {
        cluster,
        rpcUrl: cluster === "localnet" ? rpcUrl : undefined,
        mode: "program",
        signature,
        authority: authority.toBase58(),
        programId: PROGRAM_ID.toBase58(),
        receiptAccount: receiptPda(authority, receipt.root)[0].toBase58(),
        anchoredAt: new Date().toISOString(),
      };
      remember({ ...receipt, anchor });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function updateDoc(text: string) {
    setDocs((ds) => ds.map((d, i) => (i === active ? { ...d, text } : d)));
    if (receipt) setResult(null);
  }

  function addDoc() {
    const title = newTitle.trim() || `Document ${docs.length + 1}`;
    let id = slugify(title);
    while (docs.some((d) => d.id === id)) id = `${id}-2`;
    setDocs((ds) => [...ds, { id, title, text: "Paste the document text here. Separate paragraphs with a blank line." }]);
    setActive(docs.length);
    setNewTitle("");
  }

  const anchor = receipt?.anchor;
  const cluster = anchor?.cluster ?? "devnet";
  // Until the status call returns, assume the server can anchor; the route answers 503 if it cannot.
  const serverCanAnchor = status ? Boolean(status.chain.authority) : true;

  return (
    <main>
      <section className="hero">
        <h1>An AI answer is only as good as the sources you can prove it came from.</h1>
        <p>
          Ask a question over your documents. Every answer comes with a receipt: the hash of each cited passage, the answer and the
          model, folded into one Merkle root and anchored on Solana. Anyone can later re-hash the sources and check them against the
          chain.
        </p>
        <StatusPills status={status} />
      </section>

      <section className="how" aria-label="How it works">
        <div>
          <strong>1. Cite</strong>Answers quote numbered passages from your documents.
        </div>
        <div>
          <strong>2. Hash</strong>Each cited paragraph, the answer and the model id become Merkle leaves.
        </div>
        <div>
          <strong>3. Anchor</strong>The root is written to a Solana program account derived from it.
        </div>
        <div>
          <strong>4. Verify</strong>Re-hash the sources in the browser; any edit breaks the match.
        </div>
      </section>

      <div className="grid">
        <div>
          <section className="card">
            <div className="step">
              <span className="step-n">1</span>
              <h2>Sources</h2>
              <span className="hint">synthetic samples, edit freely</span>
            </div>
            <div className="tabs" role="tablist">
              {docs.map((d, i) => (
                <button
                  key={d.id}
                  role="tab"
                  aria-selected={i === active}
                  className={`tab${edited(d) ? " changed" : ""}`}
                  onClick={() => setActive(i)}
                  title={d.title}
                >
                  {d.title}
                </button>
              ))}
            </div>
            {docs[active] && (
              <textarea value={docs[active].text} onChange={(e) => updateDoc(e.target.value)} spellCheck={false} aria-label="Document text" />
            )}
            <div className="row" style={{ marginTop: 10 }}>
              <input type="text" placeholder="New document title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
              <button className="btn ghost small" onClick={addDoc}>
                Add document
              </button>
              <button
                className="btn ghost small"
                onClick={() => {
                  setDocs(SAMPLE_DOCUMENTS);
                  setActive(0);
                  setResult(null);
                }}
              >
                Reset samples
              </button>
            </div>
            <p className="small faint" style={{ margin: "10px 0 0" }}>
              Each paragraph (text between blank lines) is one citable passage. {chunksById.get(docs[active]?.id)?.length ?? 0} paragraphs in this
              document.
            </p>
          </section>

          <section className="card">
            <div className="step">
              <span className="step-n">2</span>
              <h2>Question</h2>
            </div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                ask();
              }}
            >
              <input type="text" value={question} onChange={(e) => setQuestion(e.target.value)} style={{ flex: 1, minWidth: 200 }} aria-label="Question" />
              <button className="btn" type="submit" disabled={busy !== null || !question.trim()}>
                {busy === "answer" ? "Answering…" : "Answer with receipt"}
              </button>
            </form>
            <div className="chips">
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  className="chip"
                  onClick={() => {
                    setQuestion(q);
                    ask(q);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </section>
        </div>

        <div>
          <section className="card">
            <div className="step">
              <span className="step-n">3</span>
              <h2>Answer</h2>
              {receipt && <span className="hint mono">{receipt.model}</span>}
            </div>
            {!result && !error && <p className="muted">Ask a question to get an answer with numbered citations.</p>}
            {result && !receipt && <p className="muted">{result.note ?? "No passage supports an answer."}</p>}
            {receipt && (
              <>
                <AnswerText text={receipt.answer} active={hover} onHover={setHover} />
                {result?.note && <p className="note">{result.note}</p>}
                <div className="sources">
                  {receipt.sources.map((s) => {
                    const chunk = chunksById.get(s.docId)?.[s.chunkIndex];
                    const doc = docs.find((d) => d.id === s.docId);
                    return (
                      <div
                        key={s.n}
                        className={`source${hover === s.n ? " on" : ""}`}
                        onMouseEnter={() => setHover(s.n)}
                        onMouseLeave={() => setHover(null)}
                      >
                        <div className="source-head">
                          <span className="cite">{s.n}</span>
                          <strong>{doc?.title ?? s.docId}</strong>
                          <span>paragraph {s.chunkIndex + 1}</span>
                          <span className="spacer" />
                          <span className="mono faint" title={s.chunkHash}>
                            sha256 {short(s.chunkHash)}
                          </span>
                        </div>
                        <p>{chunk?.text}</p>
                        <button className="linkbtn small" onClick={() => download(`proof-source-${s.n}.json`, sourceProof(receipt, s.n))}>
                          Download inclusion proof
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {error && <p className="error">{error}</p>}
          </section>

          {receipt && (
            <section className="card">
              <div className="step">
                <span className="step-n">4</span>
                <h2>Receipt</h2>
                <span className="hint">{receipt.leaves.length} leaves</span>
              </div>
              <div className="label">Merkle root</div>
              <div className="root">{receipt.root}</div>
              <div className="tree-wrap"><MerkleTree leaves={receipt.leaves} /></div>
              <table className="leaves">
                <thead>
                  <tr>
                    <th className="k">Leaf</th>
                    <th>Preimage</th>
                    <th className="h">Hash</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.leaves.map((l, i) => (
                    <tr key={i}>
                      <td className="k">{l.kind}</td>
                      <td className="mono" title={l.preimage}>
                        {l.preimage}
                      </td>
                      <td className="mono h">{short(l.hash, 6)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!anchor && (
                <div className="row" style={{ marginTop: 16 }}>
                  {serverCanAnchor && (
                    <button className="btn accent" onClick={anchorWithServerKey} disabled={busy !== null}>
                      {busy === "anchor" ? "Anchoring…" : `Anchor on Solana ${status?.chain.cluster ?? "devnet"}`}
                    </button>
                  )}
                  {hasWallet && (
                    <button className={serverCanAnchor ? "btn ghost" : "btn accent"} onClick={anchorWithWallet} disabled={busy !== null}>
                      {busy === "anchor" && !serverCanAnchor ? "Anchoring…" : "Anchor with my wallet"}
                    </button>
                  )}
                  {!serverCanAnchor && !hasWallet && (
                    <span className="muted small">
                      This server has no devnet key. Open the <Link href="/verify">verifier</Link> to check a receipt that is already on chain.
                    </span>
                  )}
                  <span className="spacer" />
                  <button className="btn ghost small" onClick={() => download(`receipt-${receipt.root.slice(0, 12)}.json`, receipt)}>
                    Download receipt
                  </button>
                </div>
              )}

              {anchor && (
                <div className="anchor-box">
                  <div className="row" style={{ marginBottom: 10 }}>
                    <span className="pill">
                      <span className="dot ok" />
                      <b>Anchored</b> on {anchor.cluster} via {anchor.mode === "program" ? "registry program" : "memo"}
                    </span>
                  </div>
                  <dl className="kv">
                    <dt>Transaction</dt>
                    <dd className="mono">
                      <a href={explorerTx(anchor.signature, cluster, anchor.rpcUrl)} target="_blank" rel="noreferrer">
                        {short(anchor.signature, 14)}
                      </a>
                    </dd>
                    {anchor.receiptAccount && (
                      <>
                        <dt>Receipt account</dt>
                        <dd className="mono">
                          <a href={explorerAddress(anchor.receiptAccount, cluster, anchor.rpcUrl)} target="_blank" rel="noreferrer">
                            {anchor.receiptAccount}
                          </a>
                        </dd>
                      </>
                    )}
                    <dt>Signed by</dt>
                    <dd className="mono">{anchor.authority}</dd>
                    {anchor.slot !== undefined && (
                      <>
                        <dt>Slot</dt>
                        <dd className="mono">{anchor.slot}</dd>
                      </>
                    )}
                  </dl>
                  <div className="row" style={{ marginTop: 14 }}>
                    <Link className="btn" href={savedId ? `/verify?id=${savedId}` : "/verify"}>
                      Open verifier
                    </Link>
                    <button className="btn ghost small" onClick={() => download(`receipt-${receipt.root.slice(0, 12)}.json`, receipt)}>
                      Download receipt
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
