/**
 * End-to-end run without the UI:
 *   answer -> receipt -> anchor on chain -> verify -> tamper -> verify again.
 * Cluster comes from SOLANA_CLUSTER (devnet by default, or localnet).
 *   SOLANA_CLUSTER=localnet npm run demo:anchor
 *   npm run demo:anchor -- "How quickly must a personal data breach be notified?" --memo
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { Connection } from "@solana/web3.js";

import { answerOffline } from "../src/lib/answer";
import { buildReceipt } from "../src/lib/receipt";
import { SAMPLE_DOCUMENTS, SAMPLE_QUESTIONS } from "../src/lib/samples";
import { anchorOnChain, chainConfig } from "../src/lib/server/chain";
import { checkOnChain, explorerAddress, explorerTx } from "../src/lib/solana";
import { verifyOffChain } from "../src/lib/verify";

async function main() {
  const args = process.argv.slice(2);
  const prefer = args.includes("--memo") ? "memo" : args.includes("--program") ? "program" : "auto";
  const question = args.find((a) => !a.startsWith("--")) ?? SAMPLE_QUESTIONS[0];
  const { cluster, rpcUrl } = chainConfig();
  console.log(`cluster: ${cluster} (${rpcUrl})`);
  console.log(`question: ${question}`);

  const a = answerOffline(question, SAMPLE_DOCUMENTS);
  const receipt = buildReceipt({
    question,
    answer: a.answer,
    model: a.model,
    generation: a.generation,
    createdAt: new Date().toISOString(),
    documents: SAMPLE_DOCUMENTS,
    citations: a.citations,
  });
  console.log(`answer:\n${receipt.answer}`);
  console.log(`root: ${receipt.root} (${receipt.leaves.length} leaves)`);

  receipt.anchor = await anchorOnChain(receipt, prefer);
  console.log(`anchored (${receipt.anchor.mode}) signature: ${receipt.anchor.signature}`);
  console.log(`explorer: ${explorerTx(receipt.anchor.signature, cluster, rpcUrl)}`);
  if (receipt.anchor.receiptAccount) {
    console.log(`receipt account: ${receipt.anchor.receiptAccount}`);
    console.log(`explorer: ${explorerAddress(receipt.anchor.receiptAccount, cluster, rpcUrl)}`);
  }

  mkdirSync("data/receipts", { recursive: true });
  const file = `data/receipts/${receipt.root.slice(0, 12)}.json`;
  writeFileSync(file, JSON.stringify(receipt, null, 2));
  console.log(`saved ${file}`);

  const connection = new Connection(rpcUrl, "confirmed");
  const clean = verifyOffChain(receipt, SAMPLE_DOCUMENTS);
  const chain = await checkOnChain(receipt, clean.recomputedRoot, connection);
  console.log(`verify untouched docs: off-chain ${clean.ok ? "VALID" : "INVALID"}, on-chain ${chain.status} (${chain.detail})`);

  const tampered = SAMPLE_DOCUMENTS.map((d) => ({ ...d, text: d.text.replace("90 days", "30 days").replace("48 hours", "72 hours") }));
  const bad = verifyOffChain(receipt, tampered);
  const badChain = await checkOnChain(receipt, bad.recomputedRoot, connection);
  console.log(`verify tampered docs: off-chain ${bad.ok ? "VALID" : "TAMPERED"}, on-chain ${badChain.status}`);
  for (const p of bad.problems) console.log(`  - ${p}`);

  if (!clean.ok || chain.status !== "anchored" || bad.ok || badChain.status === "anchored") {
    console.error("UNEXPECTED RESULT");
    process.exit(1);
  }
  console.log("OK: valid receipt verified, tampered copy rejected.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
