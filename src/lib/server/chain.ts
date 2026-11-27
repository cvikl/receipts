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

/** DEVNET ONLY. The demo signs with a throwaway keypair stored in .devnet/ (gitignored). */
export const DEFAULT_KEYPAIR = ".devnet/devnet-only-throwaway.json";

export function chainConfig(): { cluster: Cluster; rpcUrl: string; keypairPath: string } {
  const cluster = (process.env.SOLANA_CLUSTER as Cluster) || "devnet";
  if (cluster === "mainnet-beta") throw new Error("mainnet is not supported by this demo");
  const rpcUrl = process.env.SOLANA_RPC_URL || rpcFor(cluster);
  if (/mainnet/i.test(rpcUrl)) throw new Error("mainnet RPC URLs are refused by this demo");
  const keypairPath = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.SOLANA_KEYPAIR || DEFAULT_KEYPAIR);
  return { cluster, rpcUrl, keypairPath };
}

export function loadKeypair(file: string): Keypair {
  if (!existsSync(file)) {
    throw new Error(`Devnet keypair not found at ${file}. Create one with: solana-keygen new -o ${DEFAULT_KEYPAIR}`);
  }
  const secret = Uint8Array.from(JSON.parse(readFileSync(file, "utf8")) as number[]);
  return Keypair.fromSecretKey(secret);
}

export type ChainStatus = {
  cluster: Cluster;
  rpcUrl: string;
  authority?: string;
  balanceSol?: number;
  programDeployed?: boolean;
  programId: string;
  error?: string;
};

export async function chainStatus(): Promise<ChainStatus> {
  const { cluster, rpcUrl, keypairPath } = chainConfig();
  const base: ChainStatus = { cluster, rpcUrl, programId: PROGRAM_ID.toBase58() };
  try {
    const kp = loadKeypair(keypairPath);
    const connection = new Connection(rpcUrl, "confirmed");
    const [balance, program] = await Promise.all([
      connection.getBalance(kp.publicKey),
      connection.getAccountInfo(PROGRAM_ID),
    ]);
    return {
      ...base,
      authority: kp.publicKey.toBase58(),
      balanceSol: balance / LAMPORTS_PER_SOL,
      programDeployed: Boolean(program?.executable),
    };
  } catch (err) {
    return { ...base, error: err instanceof Error ? err.message : String(err) };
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
