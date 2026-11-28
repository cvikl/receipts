import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { exampleById } from "../examples";
import type { Receipt } from "../receipt";

/**
 * Receipts are small JSON files. They go to RECEIPTS_DIR when it is set (the
 * container volume), otherwise to data/receipts. On a
 * serverless host the project folder is read-only, so they go to the temp
 * folder, which lasts only as long as the instance. That is fine: the browser
 * keeps its own copy and the chain holds the root. This store is a convenience
 * for share links, not the record.
 */
const DIRS = [
  ...(process.env.RECEIPTS_DIR ? [process.env.RECEIPTS_DIR] : []),
  path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "receipts"),
  path.join(os.tmpdir(), "prov-receipts"),
];

export function receiptId(receipt: Receipt): string {
  return receipt.root.slice(0, 16);
}

/** Best effort. Returns the id even when nothing could be written. */
export async function saveReceipt(receipt: Receipt): Promise<string> {
  const id = receiptId(receipt);
  for (const dir of DIRS) {
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, `${id}.json`), JSON.stringify(receipt, null, 2));
      break;
    } catch {
      // read-only folder: try the next one
    }
  }
  return id;
}

export async function loadReceipt(id: string): Promise<Receipt | null> {
  if (!/^[0-9a-f]{12,64}$/.test(id)) return null;
  const example = exampleById(id);
  if (example) return example;
  for (const dir of DIRS) {
    try {
      return JSON.parse(await readFile(path.join(dir, `${id.slice(0, 16)}.json`), "utf8")) as Receipt;
    } catch {
      // not in this folder
    }
  }
  return null;
}
