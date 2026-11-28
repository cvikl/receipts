// A small MCP server over HTTP with one tool, check_claims. Stateless JSON-RPC: any MCP client
// that speaks the streamable HTTP transport can add this URL and call the tool.
import { NextResponse } from "next/server";

import { BadInput, check, forAgent, TooManyRequests } from "@/lib/report/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TOOL = {
  name: "check_claims",
  title: "Check a Solana project's promises against the chain",
  description:
    "Reads what a Solana token or project promises on its website, docs and token description (for example: mint renounced, 0% tax, no backdoors, immutable contracts), quotes each promise word for word, and checks it against Solana accounts. Returns one result per promise: Holds, Contradicted by the chain, Partly holds, or Cannot be checked from public data, with the account that settles it. Call this before buying a token. It does not cover liquidity, and it returns facts, not a rating.",
  inputSchema: {
    type: "object",
    properties: {
      mint: { type: "string", description: "The token's mint address (base58)." },
      url: { type: "string", description: "The project's website or docs link." },
      program: { type: "string", description: "Optional: the project's program address, for 'immutable contracts' claims." },
    },
    additionalProperties: false,
  },
};

type Rpc = { jsonrpc?: string; id?: number | string | null; method?: string; params?: Record<string, unknown> };

async function answer(req: Request, msg: Rpc): Promise<unknown | null> {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (!msg.method) return fail(-32600, "Invalid request");
  if (msg.method.startsWith("notifications/")) return null;
  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2025-06-18",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "receipts", title: "Receipts", version: "1.0.0" },
        instructions: "Use check_claims before buying a Solana token: it shows what the project said and what the chain says.",
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: [TOOL] });
    case "tools/call": {
      const params = msg.params || {};
      if (params.name !== TOOL.name) return fail(-32602, `Unknown tool: ${String(params.name)}`);
      const args = (params.arguments || {}) as Record<string, unknown>;
      const str = (k: string) => (typeof args[k] === "string" ? (args[k] as string).slice(0, 600) : null);
      const who = `mcp:${(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local"}`;
      try {
        const report = await check({ mint: str("mint"), url: str("url"), program: str("program") }, who);
        const out = forAgent(report);
        const lines = [out.summary, ...out.claims.map((c) => `- ${c.result}: they said "${c.they_said}". ${c.the_chain_says}${c.explorer ? ` (${c.explorer})` : ""}`), `Report: ${out.report_url}`];
        return reply({ content: [{ type: "text", text: lines.join("\n") }], structuredContent: out, isError: false });
      } catch (err) {
        const message = err instanceof BadInput || err instanceof TooManyRequests ? err.message : "The check could not be completed.";
        return reply({ content: [{ type: "text", text: message }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => answer(req, m as Rpc)))).filter(Boolean);
    return out.length ? NextResponse.json(out) : new NextResponse(null, { status: 202 });
  }
  const out = await answer(req, body as Rpc);
  return out ? NextResponse.json(out) : new NextResponse(null, { status: 202 });
}

export async function GET() {
  return NextResponse.json({ error: "This MCP endpoint answers POST requests (streamable HTTP, no event stream)." }, { status: 405, headers: { allow: "POST" } });
}
