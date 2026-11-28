// Writes a report's Merkle root to the registry program on devnet. DEVNET ONLY: the signer is a
// throwaway key with test SOL. Never mainnet, never real funds.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { Connection, Keypair, LAMPORTS_PER_SOL, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";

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

export async function anchorRoot(args: RecordArgs): Promise<{ anchor: ReportAnchor | null; note: string }> {
  const kp = signer();
  if (!kp) return { anchor: null, note: "This server has no devnet signer, so the report root was not written to Solana." };
  if (!withinBudget()) return { anchor: null, note: "The hourly limit of devnet writes was reached, so this report root was not written to Solana." };
  const rpcUrl = process.env.SOLANA_DEVNET_RPC_URL || DEVNET_RPC;
  const connection = new Connection(rpcUrl, "confirmed");
  if ((await connection.getGenesisHash()) === MAINNET_GENESIS) throw new Error("refusing to write to mainnet");
  const balance = await connection.getBalance(kp.publicKey);
  if (balance < 0.01 * LAMPORTS_PER_SOL) return { anchor: null, note: "The devnet test wallet is empty, so the report root was not written to Solana." };
  const account = recordAddress(kp.publicKey, args.root);
  const signature = await sendAndConfirmTransaction(connection, new Transaction().add(anchorInstruction(args, kp.publicKey)), [kp], { commitment: "confirmed" });
  sent.push(Date.now());
  const status = await connection.getSignatureStatus(signature);
  return {
    anchor: {
      cluster: "devnet",
      program: PROGRAM_ID.toBase58(),
      publisher: kp.publicKey.toBase58(),
      account: account.toBase58(),
      signature,
      slot: status.value?.slot ?? null,
      explorerTx: explorerUrl(signature, "devnet", "tx"),
      explorerAccount: explorerUrl(account.toBase58(), "devnet"),
    },
    note: "",
  };
}
