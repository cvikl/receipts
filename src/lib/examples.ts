import type { Receipt } from "./receipt";
import data from "./examples.json";

/**
 * Receipts that were anchored on Solana devnet ahead of time, over the sample
 * documents. They ship with the app so the verifier has something real to
 * check on a fresh deployment, before anyone has anchored anything.
 */
export const EXAMPLE_RECEIPTS = data as unknown as Receipt[];

export function exampleById(id: string): Receipt | null {
  return EXAMPLE_RECEIPTS.find((r) => r.root.startsWith(id)) ?? null;
}
