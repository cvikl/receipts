// Writes a report's Merkle root to the registry program on devnet. DEVNET ONLY: the signer is a
// throwaway key with test SOL. Never mainnet, never real funds.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { Connection, Keypair, Transaction } from "@solana/web3.js";

import { explorerUrl } from "../chain/rpc";
import { anchorInstruction, DEVNET_RPC, PROGRAM_ID, recordAddress, type RecordArgs } from "../registry";
import type { ReportAnchor } from "./types";

const KEY_ENV = "SOLANA_DEVNET_SECRET_KEY";
const KEY_FILE = ".devnet/devnet-only-throwaway.json";
const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

function signer(): Keypair | null {
  const file = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.SOLANA_KEYPAIR || KEY_FILE);
  const raw = process.env[KEY_ENV]?.trim() || (existsSync(file) ? readFileSync(file, "utf8") : "");
  if (!raw) return null;
  try {
    const numbers = JSON.parse(raw) as number[];
    return Array.isArray(numbers) && numbers.length === 64 ? Keypair.fromSecretKey(Uint8Array.from(numbers)) : null;
  } catch {
    return null;
  }
}

export function publisherAddress(): string | null {
  return signer()?.publicKey.toBase58() || null;
}

const sent: number[] = [];
/** A ceiling on writes per hour, so public visitors cannot drain the test wallet. */
function withinBudget(perHour = 120): boolean {
  const now = Date.now();
  while (sent.length && now - sent[0] > 3_600_000) sent.shift();
  return sent.length < perHour;
}

let genesisChecked = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs one RPC call, waiting and trying again when the public node says "too many requests". */
async function patient<T>(call: () => Promise<T>, tries = 5): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await call();
    } catch (err) {
      last = err;
      if (!/429|Too Many Requests|too many requests/i.test(String(err))) throw err;
      await sleep(1500 * (i + 1));
    }
  }
  throw last;
}

export function devnetRpc(): string {
  if (process.env.SOLANA_DEVNET_RPC_URL) return process.env.SOLANA_DEVNET_RPC_URL;
  if (process.env.HELIUS_API_KEY) return `https://devnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;
  return DEVNET_RPC;
}

export async function anchorRoot(args: RecordArgs): Promise<{ anchor: ReportAnchor | null; note: string }> {
  const kp = signer();
  if (!kp) return { anchor: null, note: "This server has no devnet signer, so the report root was not written to Solana." };
  if (!withinBudget()) return { anchor: null, note: "The hourly limit of devnet writes was reached, so this report root was not written to Solana." };
  const connection = new Connection(devnetRpc(), { commitment: "confirmed", disableRetryOnRateLimit: true });
  if (!genesisChecked) {
    if ((await patient(() => connection.getGenesisHash())) === MAINNET_GENESIS) throw new Error("refusing to write to mainnet");
    genesisChecked = true;
  }
  const account = recordAddress(kp.publicKey, args.root);
  const latest = await patient(() => connection.getLatestBlockhash("confirmed"));
  const tx = new Transaction({ feePayer: kp.publicKey, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight }).add(anchorInstruction(args, kp.publicKey));
  tx.sign(kp);
  const signature = await patient(() => connection.sendRawTransaction(tx.serialize(), { preflightCommitment: "confirmed" }));
  sent.push(Date.now());
  // Wait for the record to be confirmed: a few spaced look-ups, not a stream of them.
  let slot: number | null = null;
  for (let i = 0; i < 14; i++) {
    await sleep(i === 0 ? 1200 : 2000);
    const status = (await patient(() => connection.getSignatureStatuses([signature]))).value[0];
    if (status?.err) throw new Error("the devnet transaction failed");
    if (status && (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized")) {
      slot = status.slot;
      break;
    }
  }
  if (slot === null) return { anchor: null, note: "The devnet transaction was sent but not confirmed in time, so this report is shown without its record." };
  return {
    anchor: {
      cluster: "devnet",
      program: PROGRAM_ID.toBase58(),
      publisher: kp.publicKey.toBase58(),
      account: account.toBase58(),
      signature,
      slot,
      explorerTx: explorerUrl(signature, "devnet", "tx"),
      explorerAccount: explorerUrl(account.toBase58(), "devnet"),
    },
    note: "",
  };
}
