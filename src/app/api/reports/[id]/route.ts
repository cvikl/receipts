import { NextResponse } from "next/server";

import { exampleById } from "@/lib/report/examples";
import { loadReport } from "@/lib/report/store";
import { cachedById } from "@/lib/report/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const report = loadReport(id) || exampleById(id) || (await cachedById(id));
  return report ? NextResponse.json(report) : NextResponse.json({ error: "No report with this id." }, { status: 404 });
}
