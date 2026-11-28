import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { Connection, Keypair, LAMPORTS_PER_SOL, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";

import type { AnchorInfo, Receipt } from "../receipt";
import {
  MEMO_PROGRAM_IDS,
  PROGRAM_ID,
  anchorReceiptInstruction,
  assertNotMainnet,
  memoInstruction,
  receiptPda,
  rpcFor,
  type Cluster,
} from "../solana";

/** DEVNET ONLY. Locally the demo signs with a throwaway keypair stored in .devnet/ (gitignored). */
export const DEFAULT_KEYPAIR = ".devnet/devnet-only-throwaway.json";
/**
 * DEVNET ONLY. On a host without the keypair file (a container), the same throwaway
 * key is read from this environment variable. Its value is the content of the
 * keypair file: a JSON array of 64 numbers. Never put a key with real funds here.
 */
export const KEY_ENV = "SOLANA_DEVNET_SECRET_KEY";

export class SignerMissing extends Error {}

export function chainConfig(): { cluster: Cluster; rpcUrl: string; keypairPath: string } {
  const cluster = (process.env.SOLANA_CLUSTER as Cluster) || "devnet";
  if (cluster === "mainnet-beta") throw new Error("mainnet is not supported by this demo");
  const rpcUrl = process.env.SOLANA_RPC_URL || rpcFor(cluster);
  if (/mainnet/i.test(rpcUrl)) throw new Error("mainnet RPC URLs are refused by this demo");
  const keypairPath = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.SOLANA_KEYPAIR || DEFAULT_KEYPAIR);
  return { cluster, rpcUrl, keypairPath };
}

function parseSecret(raw: string, where: string): Keypair {
  let numbers: unknown;
  try {
    numbers = JSON.parse(raw);
  } catch {
    throw new Error(`${where} is not valid JSON. It must be the keypair file content: a JSON array of 64 numbers.`);
  }
  if (!Array.isArray(numbers) || numbers.length !== 64 || numbers.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    throw new Error(`${where} must be a JSON array of 64 numbers between 0 and 255.`);
  }
  return Keypair.fromSecretKey(Uint8Array.from(numbers as number[]));
}

/** The signer comes from the environment variable when it is set, otherwise from the keypair file. */
export function loadKeypair(file: string): Keypair {
  const fromEnv = process.env[KEY_ENV]?.trim();
  if (fromEnv) return parseSecret(fromEnv, KEY_ENV);
  if (!existsSync(file)) {
    throw new SignerMissing(
      `No devnet signer on this server. Set ${KEY_ENV}, or create a key file with: solana-keygen new -o ${DEFAULT_KEYPAIR}`,
    );
  }
  return parseSecret(readFileSync(file, "utf8"), file);
}

export type ChainStatus = {
  cluster: Cluster;
  rpcUrl: string;
  /** False when the server has no devnet key: it can answer and verify, but not anchor. */
  signer: boolean;
  authority?: string;
  balanceSol?: number;
  programDeployed?: boolean;
  programId: string;
  error?: string;
};

export async function chainStatus(): Promise<ChainStatus> {
  const { cluster, rpcUrl, keypairPath } = chainConfig();
  const base: ChainStatus = { cluster, rpcUrl, signer: false, programId: PROGRAM_ID.toBase58() };
  let kp: Keypair | null = null;
  try {
    kp = loadKeypair(keypairPath);
  } catch (err) {
    if (!(err instanceof SignerMissing)) return { ...base, error: err instanceof Error ? err.message : String(err) };
  }
  try {
    const connection = new Connection(rpcUrl, "confirmed");
    const [balance, program] = await Promise.all([
      kp ? connection.getBalance(kp.publicKey) : Promise.resolve(undefined),
      connection.getAccountInfo(PROGRAM_ID),
    ]);
    return {
      ...base,
      signer: Boolean(kp),
      authority: kp?.publicKey.toBase58(),
      balanceSol: balance === undefined ? undefined : balance / LAMPORTS_PER_SOL,
      programDeployed: Boolean(program?.executable),
    };
  } catch (err) {
    return { ...base, signer: Boolean(kp), authority: kp?.publicKey.toBase58(), error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Anchors the receipt root. Uses the registry program when it is deployed on
 * the configured cluster, otherwise falls back to an SPL Memo transaction.
 */
export async function anchorOnChain(receipt: Receipt, prefer: "auto" | "program" | "memo" = "auto"): Promise<AnchorInfo> {
  const { cluster, rpcUrl, keypairPath } = chainConfig();
  const kp = loadKeypair(keypairPath);
  const connection = new Connection(rpcUrl, "confirmed");
  await assertNotMainnet(connection);

  let mode: "program" | "memo" = prefer === "memo" ? "memo" : "program";
  if (prefer === "auto") {
    const program = await connection.getAccountInfo(PROGRAM_ID);
    mode = program?.executable ? "program" : "memo";
  }

  const balance = await connection.getBalance(kp.publicKey);
  if (balance < 0.003 * LAMPORTS_PER_SOL) {
    throw new Error(
      `Devnet wallet ${kp.publicKey.toBase58()} has ${balance / LAMPORTS_PER_SOL} SOL. Fund it with devnet SOL at https://faucet.solana.com (devnet only).`,
    );
  }

  let ix;
  if (mode === "program") {
    ix = anchorReceiptInstruction(receipt, kp.publicKey);
  } else {
    const infos = await connection.getMultipleAccountsInfo(MEMO_PROGRAM_IDS);
    const memoId = MEMO_PROGRAM_IDS.find((_, i) => infos[i]?.executable);
    if (!memoId) throw new Error("No SPL Memo program found on this cluster.");
    ix = memoInstruction(receipt, kp.publicKey, memoId);
  }
  const tx = new Transaction().add(ix);
  const signature = await sendAndConfirmTransaction(connection, tx, [kp], { commitment: "confirmed" });
  const status = await connection.getSignatureStatus(signature);
  return {
    cluster,
    rpcUrl: cluster === "localnet" ? rpcUrl : undefined,
    mode,
    signature,
    authority: kp.publicKey.toBase58(),
    programId: mode === "program" ? PROGRAM_ID.toBase58() : undefined,
    receiptAccount: mode === "program" ? receiptPda(kp.publicKey, receipt.root)[0].toBase58() : undefined,
    slot: status.value?.slot,
    anchoredAt: new Date().toISOString(),
  };
}
