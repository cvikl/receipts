import { llmConfigured, DEFAULT_LLM_MODEL } from "@/lib/llm";
import { OFFLINE_MODEL_ID } from "@/lib/answer";
import { chainStatus } from "@/lib/server/chain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const chain = await chainStatus();
  const llm = llmConfigured();
  return Response.json({
    chain,
    answerer: llm ? { mode: "llm", model: process.env.LLM_MODEL || DEFAULT_LLM_MODEL } : { mode: "offline", model: OFFLINE_MODEL_ID },
  });
}
