// The on-chain registry program (Anchor, devnet). One small account per anchored root, at an
// address derived from the publisher and the root: ["receipt", publisher, root].
// Works in the browser and on the server.
import { Connection, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { Buffer } from "buffer";

export const PROGRAM_ID = new PublicKey("7ut8vsTS4a9UNZDx5jZprS9vnkZa2D3xsWJZyVjSqdJb");
export const DEVNET_RPC = "https://api.devnet.solana.com";
/** Stored with every record so a reader knows what the root covers. */
export const RECORD_KIND = "receipts/claims-report/1";

const SEED = utf8ToBytes("receipt");
const disc = (preimage: string) => sha256(utf8ToBytes(preimage)).slice(0, 8);
const IX_ANCHOR = disc("global:anchor_receipt");
const ACCOUNT = disc("account:Receipt");

export function recordAddress(publisher: PublicKey, rootHex: string): PublicKey {
  return PublicKey.findProgramAddressSync([SEED, publisher.toBytes(), hexToBytes(rootHex)], PROGRAM_ID)[0];
}

export type RecordArgs = { root: string; contentHash: string; subjectHash: string; leafCount: number; claimCount: number };

export function anchorInstruction(args: RecordArgs, publisher: PublicKey): TransactionInstruction {
  const kind = utf8ToBytes(RECORD_KIND);
  const data = Buffer.alloc(8 + 32 * 3 + 4 + kind.length + 4);
  let o = 0;
  data.set(IX_ANCHOR, o);
  o += 8;
  for (const hex of [args.root, args.contentHash, args.subjectHash]) {
    data.set(hexToBytes(hex), o);
    o += 32;
  }
  data.writeUInt32LE(kind.length, o);
  o += 4;
  data.set(kind, o);
  o += kind.length;
  data.writeUInt16LE(args.leafCount, o);
  data.writeUInt16LE(args.claimCount, o + 2);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: publisher, isSigner: true, isWritable: true },
      { pubkey: recordAddress(publisher, args.root), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export type OnChainRecord = {
  publisher: string;
  root: string;
  contentHash: string;
  subjectHash: string;
  kind: string;
  leafCount: number;
  claimCount: number;
  anchoredAt: number;
  slot: number;
};

export function decodeRecord(data: Uint8Array): OnChainRecord {
  for (let i = 0; i < 8; i++) if (data[i] !== ACCOUNT[i]) throw new Error("not a registry record");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 9;
  const take = () => {
    const part = data.slice(o, o + 32);
    o += 32;
    return part;
  };
  const publisher = new PublicKey(take()).toBase58();
  const root = bytesToHex(take());
  const content = bytesToHex(take());
  const subject = bytesToHex(take());
  const len = view.getUint32(o, true);
  o += 4;
  const kind = new TextDecoder().decode(data.slice(o, o + len));
  o += len;
  const leafCount = view.getUint16(o, true);
  const claimCount = view.getUint16(o + 2, true);
  o += 4;
  const anchoredAt = Number(view.getBigInt64(o, true));
  const slot = Number(view.getBigUint64(o + 8, true));
  return { publisher, root, contentHash: content, subjectHash: subject, kind, leafCount, claimCount, anchoredAt, slot };
}

export type RootCheck =
  | { status: "found"; address: string; record: OnChainRecord }
  | { status: "absent"; address: string }
  | { status: "error"; address: string; detail: string };

/** Looks up the record for a root. A changed report has a different root, so nothing is there. */
export async function lookupRoot(publisher: string, rootHex: string, rpcUrl = DEVNET_RPC): Promise<RootCheck> {
  const address = recordAddress(new PublicKey(publisher), rootHex);
  try {
    const info = await new Connection(rpcUrl, "confirmed").getAccountInfo(address);
    if (!info) return { status: "absent", address: address.toBase58() };
    if (!info.owner.equals(PROGRAM_ID)) return { status: "error", address: address.toBase58(), detail: "The account belongs to another program." };
    const record = decodeRecord(info.data);
    if (record.root !== rootHex) return { status: "error", address: address.toBase58(), detail: "The record holds a different root." };
    return { status: "found", address: address.toBase58(), record };
  } catch (err) {
    return { status: "error", address: address.toBase58(), detail: err instanceof Error ? err.message : String(err) };
  }
}
