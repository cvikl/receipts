import { answerQuestion } from "@/lib/llm";
import { buildReceipt } from "@/lib/receipt";
import { errorResponse, parseDocuments, parseQuestion } from "@/lib/server/validate";

export const runtime = "nodejs";

/** Answers a question over the given documents and returns an unanchored receipt. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { question?: unknown; documents?: unknown };
    const question = parseQuestion(body.question);
    const documents = parseDocuments(body.documents);
    const result = await answerQuestion(question, documents);
    if (result.citations.length === 0) {
      return Response.json({ answer: result.answer, note: result.note ?? "No source supports an answer.", receipt: null });
    }
    const receipt = buildReceipt({
      question,
      answer: result.answer,
      model: result.model,
      generation: result.generation,
      createdAt: new Date().toISOString(),
      documents,
      citations: result.citations,
    });
    return Response.json({ answer: result.answer, note: result.note, receipt });
  } catch (err) {
    return errorResponse(err);
  }
}
