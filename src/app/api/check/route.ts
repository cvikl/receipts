import { NextResponse } from "next/server";

import { BadInput, check, forAgent, TooManyRequests } from "@/lib/report/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function caller(req: Request): string {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
}

async function handle(req: Request, raw: Record<string, unknown>) {
  const pick = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).slice(0, 600) : null);
  try {
    const report = await check({ input: pick("input"), url: pick("url"), mint: pick("mint"), program: pick("program") }, caller(req));
    if (raw.format === "agent") return NextResponse.json(forAgent(report, new URL(req.url).origin.replace("http://0.0.0.0:3000", "")));
    return NextResponse.json(report);
  } catch (err) {
    if (err instanceof BadInput) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof TooManyRequests) return NextResponse.json({ error: err.message }, { status: 429 });
    return NextResponse.json({ error: "The check could not be completed. Try again in a moment." }, { status: 502 });
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return handle(req, body);
}

/** GET /api/check?mint=...&url=...&format=agent : the same check for scripts and agents. */
export async function GET(req: Request) {
  return handle(req, Object.fromEntries(new URL(req.url).searchParams));
}
