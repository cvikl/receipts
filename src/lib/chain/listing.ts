// When only a token address is given: the website the token's own listing names.
type DexPair = { baseToken?: { address: string }; info?: { websites?: { url: string }[] } };

export async function listedWebsite(mint: string): Promise<string | null> {
  try {
    const res = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return null;
    const pairs = (await res.json()) as DexPair[];
    if (!Array.isArray(pairs)) return null;
    // Only a pair where this token is the base token describes this token's own website.
    return pairs.filter((p) => p.baseToken?.address === mint).map((p) => p.info?.websites?.[0]?.url).find(Boolean) || null;
  } catch {
    return null;
  }
}
