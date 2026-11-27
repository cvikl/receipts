import Anthropic from "@anthropic-ai/sdk";

import { answerOffline, buildPrompt, renumberCitations, type AnswerResult } from "./answer";
import type { SourceDocument } from "./documents";
import { allChunks } from "./answer";
import { rankChunks } from "./retrieve";

export const DEFAULT_LLM_MODEL = "claude-opus-5-5";

export function llmConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/**
 * Pluggable answerer. With ANTHROPIC_API_KEY set, a hosted language model writes the answer
 * from the top retrieved passages and must cite them; without a key (or on any
 * error) the offline extractive answerer runs, so the demo never needs a key.
 */
export async function answerQuestion(question: string, docs: SourceDocument[]): Promise<AnswerResult> {
  if (!llmConfigured()) return answerOffline(question, docs);

  const context = rankChunks(question, allChunks(docs))
    .slice(0, 6)
    .map((r) => r.chunk);
  if (context.length === 0) return answerOffline(question, docs);

  const model = process.env.LLM_MODEL || DEFAULT_LLM_MODEL;
  try {
    const client = new Anthropic();
    const response = await client.beta.messages.create({
      model,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      messages: [{ role: "user", content: buildPrompt(question, context) }],
    });
    if (response.stop_reason === "refusal") {
      return { ...answerOffline(question, docs), note: "The model declined; offline answer shown instead." };
    }
    const text = response.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    const { answer, citations } = renumberCitations(text, context);
    if (citations.length === 0) {
      return { ...answerOffline(question, docs), note: "The model answer had no valid citations; offline answer shown instead." };
    }
    return { answer, citations, model: response.model || model, generation: "llm", context };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ...answerOffline(question, docs), note: `LLM call failed (${msg.slice(0, 120)}); offline answer shown instead.` };
  }
}
