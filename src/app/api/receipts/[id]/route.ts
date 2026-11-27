import { loadReceipt } from "@/lib/server/store";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const receipt = await loadReceipt(id);
  if (!receipt) return Response.json({ error: "receipt not found" }, { status: 404 });
  return Response.json({ receipt });
}
