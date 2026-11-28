import { SignerMissing, anchorOnChain } from "@/lib/server/chain";
import { saveReceipt } from "@/lib/server/store";
import { errorResponse, parseReceipt } from "@/lib/server/validate";
import { merkleRoot } from "@/lib/merkle";
import { verifyOffChain } from "@/lib/verify";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Small brake so a public demo cannot be used to drain the devnet key in a loop. Per server instance. */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const recent: number[] = [];

function allow(): boolean {
  const now = Date.now();
  while (recent.length && now - recent[0] > WINDOW_MS) recent.shift();
  if (recent.length >= MAX_PER_WINDOW) return false;
  recent.push(now);
  return true;
}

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
    const docs = Array.isArray(body.documents) ? (body.documents as never) : [];
    const check = verifyOffChain(receipt, docs);
    const selfConsistent =
      check.formatOk && check.questionOk && check.answerOk && check.leavesOk && merkleRoot(receipt.leaves.map((l) => l.hash)) === receipt.root;
    if (!selfConsistent) return Response.json({ error: "receipt root does not match its own leaves" }, { status: 400 });
    if (Array.isArray(body.documents) && !check.ok) {
      return Response.json({ error: `receipt does not match the documents: ${check.problems.join("; ")}` }, { status: 400 });
    }
    if (!allow()) return Response.json({ error: "Too many anchors from this demo server in the last 10 minutes. Try again shortly." }, { status: 429 });
    const anchor = await anchorOnChain(receipt, body.mode ?? "auto");
    const anchored = { ...receipt, anchor };
    const id = await saveReceipt(anchored);
    return Response.json({ receipt: anchored, id });
  } catch (err) {
    if (err instanceof SignerMissing) {
      return Response.json(
        { error: "This server has no devnet signing key, so it cannot anchor. You can still anchor with your own wallet, or verify the example receipts." },
        { status: 503 },
      );
    }
    return errorResponse(err);
  }
}
