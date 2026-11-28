/**
 * Verify a saved receipt from the command line against the shipped document set
 * it cites (or a folder of <docId>.txt files).
 *   npm run demo:verify -- data/receipts/<file>.json [--docs folder]
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { Connection } from "@solana/web3.js";

import type { SourceDocument } from "../src/lib/documents";
import type { Receipt } from "../src/lib/receipt";
import { DEFAULT_SET, setForDocIds } from "../src/lib/docsets";
import { checkOnChain, rpcFor } from "../src/lib/solana";
import { verifyOffChain } from "../src/lib/verify";

async function main() {
  const [file, ...rest] = process.argv.slice(2);
  if (!file) throw new Error("usage: verify-receipt <receipt.json> [--docs folder]");
  const receipt = JSON.parse(readFileSync(file, "utf8")) as Receipt;
  let docs: SourceDocument[] = (setForDocIds(receipt.documents.map((d) => d.docId)) ?? DEFAULT_SET).documents;
  const i = rest.indexOf("--docs");
  if (i >= 0) {
    const dir = rest[i + 1];
    docs = readdirSync(dir)
      .filter((f) => f.endsWith(".txt"))
      .map((f) => ({ id: path.basename(f, ".txt"), title: path.basename(f, ".txt"), text: readFileSync(path.join(dir, f), "utf8") }));
  }
  const off = verifyOffChain(receipt, docs);
  for (const s of off.sources) console.log(`[${s.n}] ${s.docId} paragraph ${s.chunkIndex + 1}: ${s.status}`);
  for (const d of off.documents) console.log(`doc ${d.docId}: ${d.status}`);
  console.log(`root ${off.rootOk ? "matches" : "DIFFERS"}: ${off.recomputedRoot}`);
  if (receipt.anchor) {
    const rpc = process.env.SOLANA_RPC_URL || receipt.anchor.rpcUrl || rpcFor(receipt.anchor.cluster);
    const chain = await checkOnChain(receipt, off.recomputedRoot, new Connection(rpc, "confirmed"));
    console.log(`on-chain (${receipt.anchor.cluster}): ${chain.status} - ${chain.detail}`);
    console.log(chain.status === "anchored" && off.ok ? "VALID" : "NOT VALID");
    process.exit(chain.status === "anchored" && off.ok ? 0 : 2);
  }
  console.log(off.ok ? "VALID off-chain (receipt not anchored)" : "NOT VALID");
  process.exit(off.ok ? 0 : 2);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
