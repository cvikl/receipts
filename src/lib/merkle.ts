import { bytesToHex, concatBytes, hexToBytes, sha256Bytes, utf8ToBytes } from "./hash";

/**
 * Binary Merkle tree with domain separation (RFC 6962 style):
 *   leaf = SHA-256(0x00 || leaf preimage)
 *   node = SHA-256(0x01 || left || right)
 * An odd node at the end of a level is carried up unchanged (no duplication),
 * which avoids the duplicate-leaf ambiguity of the Bitcoin construction.
 */
const LEAF_PREFIX = new Uint8Array([0x00]);
const NODE_PREFIX = new Uint8Array([0x01]);

export type ProofStep = { sibling: string; side: "left" | "right" };

export function hashLeaf(preimage: string): string {
  return bytesToHex(sha256Bytes(concatBytes(LEAF_PREFIX, utf8ToBytes(preimage))));
}

export function hashNode(leftHex: string, rightHex: string): string {
  return bytesToHex(sha256Bytes(concatBytes(NODE_PREFIX, hexToBytes(leftHex), hexToBytes(rightHex))));
}

function nextLevel(level: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < level.length; i += 2) {
    if (i + 1 < level.length) out.push(hashNode(level[i], level[i + 1]));
    else out.push(level[i]);
  }
  return out;
}

export function merkleRoot(leaves: string[]): string {
  if (leaves.length === 0) throw new Error("Merkle tree needs at least one leaf");
  let level = leaves;
  while (level.length > 1) level = nextLevel(level);
  return level[0];
}

export function merkleProof(leaves: string[], index: number): ProofStep[] {
  if (index < 0 || index >= leaves.length) throw new Error("leaf index out of range");
  const proof: ProofStep[] = [];
  let level = leaves;
  let i = index;
  while (level.length > 1) {
    const isRight = i % 2 === 1;
    const siblingIndex = isRight ? i - 1 : i + 1;
    if (siblingIndex < level.length) {
      proof.push({ sibling: level[siblingIndex], side: isRight ? "left" : "right" });
    }
    level = nextLevel(level);
    i = Math.floor(i / 2);
  }
  return proof;
}

export function verifyProof(leaf: string, proof: ProofStep[], root: string): boolean {
  let acc = leaf;
  for (const step of proof) {
    acc = step.side === "left" ? hashNode(step.sibling, acc) : hashNode(acc, step.sibling);
  }
  return acc === root;
}
