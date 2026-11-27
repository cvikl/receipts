import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { Receipt } from "../receipt";

const DIR = path.join(process.cwd(), "data", "receipts");

export function receiptId(receipt: Receipt): string {
  return receipt.root.slice(0, 16);
}

export async function saveReceipt(receipt: Receipt): Promise<string> {
  await mkdir(DIR, { recursive: true });
  const id = receiptId(receipt);
  await writeFile(path.join(DIR, `${id}.json`), JSON.stringify(receipt, null, 2));
  return id;
}

export async function loadReceipt(id: string): Promise<Receipt | null> {
  if (!/^[0-9a-f]{12,64}$/.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(DIR, `${id.slice(0, 16)}.json`), "utf8")) as Receipt;
  } catch {
    return null;
  }
}
