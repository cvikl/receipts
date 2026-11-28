/**
 * Tamper benchmark from the command line.
 *   npm run bench                    default seed, prints the table
 *   npm run bench -- --seed 7        another seed: other positions, same guarantees
 *   npm run bench -- --write         also writes src/lib/bench-results.json (the numbers shown on the page)
 */
import { writeFileSync } from "node:fs";

import { BENCH_SEED, runBench } from "../src/lib/bench";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const seed = Number(flag("--seed") ?? BENCH_SEED);
const rounds = Number(flag("--rounds") ?? 3);

const started = Date.now();
const res = runBench(seed, rounds);
const ms = Date.now() - started;

console.log(`seed ${res.seed}, ${res.rounds} rounds, ${ms} ms`);
for (const s of res.sets) console.log(`  ${s.kind.padEnd(9)} ${s.name}: ${s.documents} documents, ${s.paragraphs} paragraphs, ${s.questions} questions`);
console.log(`${res.receipts} receipts, ${res.citedSources} cited sources\n`);
const width = Math.max(...res.byKind.map((k) => k.kind.length));
for (const group of ["tampered", "harmless"] as const) {
  console.log(group === "tampered" ? "TAMPERED (must be rejected)" : "HARMLESS (must stay valid)");
  for (const k of res.byKind.filter((x) => x.group === group)) console.log(`  ${k.kind.padEnd(width)}  ${String(k.correct).padStart(4)} / ${k.total}`);
  console.log("");
}
console.log(`tampered copies rejected: ${res.tampered.rejected} of ${res.tampered.total}   false passes: ${res.tampered.falsePasses}`);
console.log(`harmless variations valid: ${res.harmless.valid} of ${res.harmless.total}   false alarms: ${res.harmless.falseAlarms}`);
console.log(`inclusion proofs verified: ${res.proofs.verified} of ${res.proofs.total}   forged proofs rejected: ${res.proofs.forgedRejected} of ${res.proofs.total}`);

if (args.includes("--write")) {
  const { failures, ...summary } = res;
  writeFileSync("src/lib/bench-results.json", `${JSON.stringify({ ...summary, failures: failures.length }, null, 2)}\n`);
  console.log("\nwrote src/lib/bench-results.json");
}
if (res.failures.length) {
  console.error(`\n${res.failures.length} UNEXPECTED:`);
  for (const f of res.failures.slice(0, 20)) console.error(`  ${f.group} / ${f.kind} / ${f.set} / ${f.question}: expected ${f.expected}, got ${f.got}`);
  process.exit(1);
}
