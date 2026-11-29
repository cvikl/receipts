import { firecrawlEnabled } from "@/lib/claims/read";
import { modelEnabled, modelName } from "@/lib/claims/model";
import { PROGRAM_ID } from "@/lib/registry";
import { publisherAddress } from "@/lib/report/record";
import { cacheCount, supabaseEnabled } from "@/lib/report/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What this server is running on. No secrets, only which parts are switched on. */
export async function GET() {
  const cached = supabaseEnabled() ? await cacheCount() : null;
  return Response.json({
    ok: true,
    cache: cached === null ? "box disk" : "supabase",
    cachedReports: cached,
    reader: firecrawlEnabled() ? "firecrawl" : "plain fetch",
    spotter: modelEnabled() ? `model (${modelName()})` : "patterns",
    mainnetRpc: process.env.HELIUS_API_KEY ? "helius" : process.env.SOLANA_MAINNET_RPC_URL ? "custom" : "public",
    registryProgram: PROGRAM_ID.toBase58(),
    registryCluster: "devnet",
    publisher: publisherAddress(),
  });
}
