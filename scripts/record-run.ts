/**
 * Records one real run on devnet for the page's replay, and the example
 * receipts that ship with the app. Needs a funded devnet key (see README).
 *   npm run devnet:record
 * Writes src/lib/recorded-run.json and src/lib/examples.json.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";

import { answerOffline } from "../src/lib/answer";
import { DOCUMENT_SETS } from "../src/lib/docsets";
import { buildReceipt, type Receipt } from "../src/lib/receipt";
import { anchorOnChain, chainConfig } from "../src/lib/server/chain";
import { checkOnChain, explorerAddress, explorerTx, receiptPda } from "../src/lib/solana";
import { verifyOffChain } from "../src/lib/verify";

const gdpr = DOCUMENT_SETS.find((s) => s.id === "gdpr")!;
const contract = DOCUMENT_SETS.find((s) => s.id === "contract")!;

function make(set: typeof gdpr, question: string): Receipt {
  const a = answerOffline(question, set.documents);
  return buildReceipt({
    question,
    answer: a.answer,
    model: a.model,
    generation: a.generation,
    createdAt: new Date().toISOString(),
    documents: set.documents,
    citations: a.citations,
  });
}

async function main() {
  const { cluster, rpcUrl } = chainConfig();
  if (cluster !== "devnet") throw new Error("record on devnet only");
  const connection = new Connection(rpcUrl, "confirmed");

  // 1. The run the page replays: the breach notification question over the GDPR articles.
  const receipt = make(gdpr, gdpr.questions[0]);
  receipt.anchor = await anchorOnChain(receipt, "program");
  const clean = verifyOffChain(receipt, gdpr.documents);
  const cleanChain = await checkOnChain(receipt, clean.recomputedRoot, connection);

  const edit = { docId: "gdpr-art-33", from: "not later than 72 hours", to: "not later than 96 hours" };
  const tamperedDocs = gdpr.documents.map((d) => (d.id === edit.docId ? { ...d, text: d.text.replace(edit.from, edit.to) } : d));
  const bad = verifyOffChain(receipt, tamperedDocs);
  const badChain = await checkOnChain(receipt, bad.recomputedRoot, connection);
  const badAddress = receiptPda(new PublicKey(receipt.anchor.authority), bad.recomputedRoot)[0].toBase58();

  if (!clean.ok || cleanChain.status !== "anchored" || bad.ok || badChain.status !== "not-found") {
    throw new Error(`unexpected result: clean ${clean.ok}/${cleanChain.status}, tampered ${bad.ok}/${badChain.status}`);
  }

  const run = {
    recordedAt: new Date().toISOString(),
    cluster,
    set: gdpr.id,
    receipt,
    explorer: {
      tx: explorerTx(receipt.anchor.signature, cluster),
      account: explorerAddress(receipt.anchor.receiptAccount!, cluster),
      program: explorerAddress(receipt.anchor.programId!, cluster),
    },
    clean: { status: cleanChain.status, detail: cleanChain.detail, slot: cleanChain.slot, root: clean.recomputedRoot },
    tampered: {
      edit,
      problems: bad.problems,
      root: bad.recomputedRoot,
      address: badAddress,
      status: badChain.status,
      detail: badChain.detail,
    },
  };
  writeFileSync("src/lib/recorded-run.json", `${JSON.stringify(run, null, 2)}\n`);
  console.log(`recorded run: ${run.explorer.tx}`);

  // 2. Example receipts for the verifier: keep what is already there, add what is missing.
  const file = "src/lib/examples.json";
  const examples: Receipt[] = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Receipt[]) : [];
  const have = (question: string, mode: string) => examples.some((e) => e.question === question && e.anchor?.mode === mode);
  const wanted: { set: typeof gdpr; question: string; mode: "program" | "memo" }[] = [
    { set: contract, question: contract.questions[0], mode: "program" },
    { set: gdpr, question: gdpr.questions[2], mode: "memo" },
  ];
  const next = [receipt, ...examples.filter((e) => e.question !== receipt.question)];
  for (const w of wanted) {
    if (have(w.question, w.mode)) continue;
    const r = make(w.set, w.question);
    r.anchor = await anchorOnChain(r, w.mode);
    const chain = await checkOnChain(r, verifyOffChain(r, w.set.documents).recomputedRoot, connection);
    if (chain.status !== "anchored") throw new Error(`example not confirmed on chain: ${chain.detail}`);
    next.push(r);
    console.log(`example (${w.mode}): ${explorerTx(r.anchor.signature, cluster)}`);
  }
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`wrote ${next.length} example receipts`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
