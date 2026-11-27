import {
  Connection,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  type Commitment,
} from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { Buffer } from "buffer";

import type { AnchorInfo, Receipt } from "./receipt";

export const PROGRAM_ID = new PublicKey("7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb");
/** SPL Memo v2 and v1. Clusters differ in which one is deployed, so both are accepted. */
export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TyNKgM2Z1ZK3iBRp4Ed2h5");
export const MEMO_V1_PROGRAM_ID = new PublicKey("Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo");
export const MEMO_PROGRAM_IDS = [MEMO_PROGRAM_ID, MEMO_V1_PROGRAM_ID];
export const RECEIPT_SEED = utf8ToBytes("receipt");
export const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

export type Cluster = AnchorInfo["cluster"];

export function rpcFor(cluster: Cluster): string {
  if (cluster === "localnet") return "http://127.0.0.1:8899";
  if (cluster === "testnet") return "https://api.testnet.solana.com";
  if (cluster === "devnet") return "https://api.devnet.solana.com";
  throw new Error("mainnet is not supported by this demo");
}

export function explorerTx(signature: string, cluster: Cluster, rpcUrl?: string): string {
  if (cluster === "localnet") {
    return `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${encodeURIComponent(rpcUrl ?? rpcFor("localnet"))}`;
  }
  return `https://explorer.solana.com/tx/${signature}?cluster=${cluster}`;
}

export function explorerAddress(address: string, cluster: Cluster, rpcUrl?: string): string {
  if (cluster === "localnet") {
    return `https://explorer.solana.com/address/${address}?cluster=custom&customUrl=${encodeURIComponent(rpcUrl ?? rpcFor("localnet"))}`;
  }
  return `https://explorer.solana.com/address/${address}?cluster=${cluster}`;
}

/** Anchor discriminators: first 8 bytes of sha256("global:<ix>") and sha256("account:<Name>"). */
export function discriminator(preimage: string): Uint8Array {
  return sha256(utf8ToBytes(preimage)).slice(0, 8);
}
const IX_ANCHOR_RECEIPT = discriminator("global:anchor_receipt");
const ACCOUNT_RECEIPT = discriminator("account:Receipt");

export function receiptPda(authority: PublicKey, rootHex: string, programId = PROGRAM_ID): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([RECEIPT_SEED, authority.toBytes(), hexToBytes(rootHex)], programId);
}

function u16le(n: number): Uint8Array {
  if (!Number.isInteger(n) || n < 0 || n > 0xffff) throw new Error("u16 out of range");
  return new Uint8Array([n & 0xff, n >> 8]);
}
function u32le(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
}
function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function encodeAnchorReceiptArgs(receipt: Receipt): Uint8Array {
  const model = utf8ToBytes(receipt.model);
  if (model.length === 0 || model.length > 64) throw new Error("model id must be 1 to 64 bytes");
  return concat([
    IX_ANCHOR_RECEIPT,
    hexToBytes(receipt.root),
    hexToBytes(receipt.answerHash),
    hexToBytes(receipt.questionHash),
    u32le(model.length),
    model,
    u16le(receipt.leaves.length),
    u16le(receipt.sources.length),
  ]);
}

export function anchorReceiptInstruction(receipt: Receipt, authority: PublicKey, programId = PROGRAM_ID): TransactionInstruction {
  const [pda] = receiptPda(authority, receipt.root, programId);
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: pda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(encodeAnchorReceiptArgs(receipt)),
  });
}

export function memoText(receipt: Receipt): string {
  return `prov-receipt/1 root=${receipt.root} answer=${receipt.answerHash} leaves=${receipt.leaves.length}`;
}

export function memoInstruction(receipt: Receipt, authority: PublicKey, programId = MEMO_PROGRAM_ID): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [{ pubkey: authority, isSigner: true, isWritable: false }],
    data: Buffer.from(utf8ToBytes(memoText(receipt))),
  });
}

export type OnChainReceipt = {
  version: number;
  authority: string;
  root: string;
  answerHash: string;
  questionHash: string;
  modelId: string;
  leafCount: number;
  sourceCount: number;
  anchoredAt: number;
  slot: number;
  revokedAt: number;
  bump: number;
};

export function decodeReceiptAccount(data: Uint8Array): OnChainReceipt {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 0; i < 8; i++) if (data[i] !== ACCOUNT_RECEIPT[i]) throw new Error("not a Receipt account");
  let o = 8;
  const version = data[o];
  o += 1;
  const authority = new PublicKey(data.slice(o, o + 32)).toBase58();
  o += 32;
  const root = bytesToHex(data.slice(o, o + 32));
  o += 32;
  const answerHash = bytesToHex(data.slice(o, o + 32));
  o += 32;
  const questionHash = bytesToHex(data.slice(o, o + 32));
  o += 32;
  const len = view.getUint32(o, true);
  o += 4;
  const modelId = new TextDecoder().decode(data.slice(o, o + len));
  o += len;
  const leafCount = view.getUint16(o, true);
  o += 2;
  const sourceCount = view.getUint16(o, true);
  o += 2;
  const anchoredAt = Number(view.getBigInt64(o, true));
  o += 8;
  const slot = Number(view.getBigUint64(o, true));
  o += 8;
  const revokedAt = Number(view.getBigInt64(o, true));
  o += 8;
  const bump = data[o];
  return { version, authority, root, answerHash, questionHash, modelId, leafCount, sourceCount, anchoredAt, slot, revokedAt, bump };
}

export type OnChainCheck = {
  status: "anchored" | "mismatch" | "not-found" | "revoked" | "no-anchor" | "error";
  detail: string;
  mode?: "program" | "memo";
  account?: OnChainReceipt;
  memo?: string;
  slot?: number;
  blockTime?: number | null;
};

/**
 * Looks the receipt up on chain. Program mode derives the PDA from authority
 * and the RECOMPUTED root, so a tampered source yields a different address and
 * the lookup fails on its own. Memo mode reads the transaction and checks the
 * memo text and the signer.
 */
export async function checkOnChain(
  receipt: Receipt,
  recomputedRoot: string,
  connection: Connection,
  commitment: Commitment = "confirmed",
): Promise<OnChainCheck> {
  const a = receipt.anchor;
  if (!a) return { status: "no-anchor", detail: "This receipt has not been anchored yet." };
  try {
    const authority = new PublicKey(a.authority);
    if (a.mode === "program") {
      const programId = new PublicKey(a.programId ?? PROGRAM_ID.toBase58());
      const [pda] = receiptPda(authority, recomputedRoot, programId);
      const info = await connection.getAccountInfo(pda, commitment);
      if (!info) {
        return {
          status: "not-found",
          mode: "program",
          detail: `No receipt account at ${pda.toBase58()} for the recomputed root. The content does not match what was anchored.`,
        };
      }
      if (!info.owner.equals(programId)) return { status: "mismatch", mode: "program", detail: "Account is not owned by the registry program." };
      const acc = decodeReceiptAccount(info.data);
      const fieldsOk =
        acc.root === recomputedRoot &&
        acc.authority === authority.toBase58() &&
        acc.answerHash === receipt.answerHash &&
        acc.questionHash === receipt.questionHash &&
        acc.modelId === receipt.model &&
        acc.leafCount === receipt.leaves.length;
      if (!fieldsOk) return { status: "mismatch", mode: "program", account: acc, detail: "On-chain record differs from the receipt." };
      if (acc.revokedAt !== 0) return { status: "revoked", mode: "program", account: acc, detail: "The publisher revoked this receipt." };
      return { status: "anchored", mode: "program", account: acc, slot: acc.slot, detail: `Receipt account ${pda.toBase58()} matches.` };
    }

    const tx = await connection.getTransaction(a.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!tx) return { status: "not-found", mode: "memo", detail: "Anchoring transaction not found on this cluster." };
    if (tx.meta?.err) return { status: "mismatch", mode: "memo", detail: "Anchoring transaction failed on chain." };
    const keys = tx.transaction.message.staticAccountKeys;
    const ix = tx.transaction.message.compiledInstructions.find((c) =>
      MEMO_PROGRAM_IDS.some((m) => keys[c.programIdIndex]?.equals(m)),
    );
    if (!ix) return { status: "mismatch", mode: "memo", detail: "Transaction carries no memo." };
    const memo = new TextDecoder().decode(ix.data);
    const signerOk = keys[0].equals(authority);
    const expected = `prov-receipt/1 root=${recomputedRoot} answer=${receipt.answerHash} leaves=${receipt.leaves.length}`;
    if (!signerOk) return { status: "mismatch", mode: "memo", memo, detail: "Memo was signed by a different key." };
    if (memo !== expected) return { status: "mismatch", mode: "memo", memo, detail: "Memo root differs from the recomputed root." };
    return { status: "anchored", mode: "memo", memo, slot: tx.slot, blockTime: tx.blockTime, detail: "Memo transaction matches." };
  } catch (err) {
    return { status: "error", detail: err instanceof Error ? err.message : String(err) };
  }
}

/** Refuses to run against mainnet, whatever URL is configured. */
export async function assertNotMainnet(connection: Connection): Promise<void> {
  const genesis = await connection.getGenesisHash();
  if (genesis === MAINNET_GENESIS) throw new Error("Refusing to anchor on mainnet: this demo is devnet/localnet only.");
}
