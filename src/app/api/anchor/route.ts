import { anchorOnChain } from "@/lib/server/chain";
import { saveReceipt } from "@/lib/server/store";
import { errorResponse, parseReceipt } from "@/lib/server/validate";
import { verifyOffChain } from "@/lib/verify";

export const runtime = "nodejs";

/**
 * Anchors a receipt root with the DEVNET-ONLY demo key. The server first
 * re-checks the receipt's internal consistency so it never anchors a root that
 * does not match its own leaves.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { receipt?: unknown; mode?: "auto" | "program" | "memo"; documents?: unknown };
    const receipt = parseReceipt(body.receipt);
    if (receipt.anchor) return Response.json({ error: "receipt is already anchored" }, { status: 409 });
    if (Array.isArray(body.documents)) {
      const check = verifyOffChain(receipt, body.documents as never);
      if (!check.ok) return Response.json({ error: `receipt does not match the documents: ${check.problems.join("; ")}` }, { status: 400 });
    }
    const anchor = await anchorOnChain(receipt, body.mode ?? "auto");
    const anchored = { ...receipt, anchor };
    const id = await saveReceipt(anchored);
    return Response.json({ receipt: anchored, id });
  } catch (err) {
    return errorResponse(err);
  }
}
