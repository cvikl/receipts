import { PublicKey } from "@solana/web3.js";

// Plain JSON-RPC reads. Every read returns the slot it was made at, so a report can name it.
export type Cluster = "mainnet" | "devnet";

export function rpcUrl(cluster: Cluster): string {
  if (cluster === "devnet") {
    if (process.env.SOLANA_DEVNET_RPC_URL) return process.env.SOLANA_DEVNET_RPC_URL;
    if (process.env.HELIUS_API_KEY) return `https://devnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;
    return "https://api.devnet.solana.com";
  }
  if (process.env.SOLANA_MAINNET_RPC_URL) return process.env.SOLANA_MAINNET_RPC_URL;
  if (process.env.HELIUS_API_KEY) return `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;
  return "https://api.mainnet-beta.solana.com";
}

export function explorerUrl(address: string, cluster: Cluster, kind: "account" | "tx" = "account"): string {
  const base = kind === "tx" ? "https://solscan.io/tx/" : "https://solscan.io/account/";
  return base + address + (cluster === "devnet" ? "?cluster=devnet" : "");
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function rpc<T>(cluster: Cluster, method: string, params: unknown[]): Promise<T> {
  let lastError = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(rpcUrl(cluster), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 429 || res.status >= 500) {
        lastError = `HTTP ${res.status}`;
        await sleep(600 * (attempt + 1) ** 2);
        continue;
      }
      const body = (await res.json()) as { result?: T; error?: { message: string } };
      if (body.error) {
        // A malformed request will not get better on a second try.
        lastError = body.error.message;
        if (/invalid param|wrongsize|not a valid/i.test(lastError)) break;
        throw new Error(lastError);
      }
      return body.result as T;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt === 4) break;
      await sleep(400 * (attempt + 1));
    }
  }
  throw new Error(`Solana RPC ${method} failed: ${lastError}`);
}

/** True for a base58 string that decodes to exactly 32 bytes. */
export function validAddress(s: string): boolean {
  try {
    return new PublicKey(s).toBase58() === s;
  } catch {
    return false;
  }
}

export type RawAccount = { address: string; owner: string; executable: boolean; data: Buffer; lamports: number };

/** Reads up to 100 accounts in one call. Missing accounts come back as null. */
export async function getAccounts(
  cluster: Cluster,
  addresses: string[],
): Promise<{ slot: number; accounts: (RawAccount | null)[] }> {
  // Strings that are not real addresses are answered as "missing" without asking the node.
  const good = addresses.filter(validAddress);
  if (good.length !== addresses.length) {
    const inner = await getAccounts(cluster, good);
    const byAddress = new Map(inner.accounts.filter(Boolean).map((a) => [a!.address, a]));
    return { slot: inner.slot, accounts: addresses.map((a) => byAddress.get(a) || null) };
  }
  if (addresses.length === 0) return { slot: await getSlot(cluster), accounts: [] };
  if (addresses.length > 100) {
    const head = await getAccounts(cluster, addresses.slice(0, 100));
    const tail = await getAccounts(cluster, addresses.slice(100));
    return { slot: head.slot, accounts: [...head.accounts, ...tail.accounts] };
  }
  type Res = {
    context: { slot: number };
    value: ({ owner: string; executable: boolean; lamports: number; data: [string, string] } | null)[];
  };
  const res = await rpc<Res>(cluster, "getMultipleAccounts", [addresses, { encoding: "base64", commitment: "confirmed" }]);
  return {
    slot: res.context.slot,
    accounts: res.value.map((v, i) =>
      v
        ? { address: addresses[i], owner: v.owner, executable: v.executable, lamports: v.lamports, data: Buffer.from(v.data[0], "base64") }
        : null,
    ),
  };
}

export async function getSlot(cluster: Cluster): Promise<number> {
  return rpc<number>(cluster, "getSlot", [{ commitment: "confirmed" }]);
}

const epochCache = new Map<Cluster, { at: number; epoch: number }>();

/** The current epoch. It changes every two days or so, so it is read at most once every ten minutes. */
export async function getEpoch(cluster: Cluster): Promise<number> {
  const hit = epochCache.get(cluster);
  if (hit && Date.now() - hit.at < 600_000) return hit.epoch;
  const info = await rpc<{ epoch: number }>(cluster, "getEpochInfo", [{ commitment: "confirmed" }]);
  epochCache.set(cluster, { at: Date.now(), epoch: info.epoch });
  return info.epoch;
}
