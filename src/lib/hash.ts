import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

export { bytesToHex, hexToBytes };

/**
 * Text is normalised before hashing so the same document hashes the same on
 * every machine: Unicode NFC and LF line endings. Nothing else is touched, so
 * any change to words, numbers or punctuation changes the hash.
 */
export function normalizeText(text: string): string {
  return text.normalize("NFC").replace(/\r\n?/g, "\n");
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  return sha256(data);
}

export function sha256Hex(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(normalizeText(text))));
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export function isHex32(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

export { utf8ToBytes };
