// Reports shown on the first screen. Each is a stored result of a real run, kept so the page
// opens instantly; the "Check again now" button re-runs it live.
import type { Report } from "./types";
import examples from "./examples.json";

export const EXAMPLES = examples as unknown as { featured: string | null; reports: Report[] };

export function loadExample(_input: { url: string | null; mint: string | null; program: string | null }): Report | null {
  return null;
}

export function exampleById(id: string): Report | null {
  return EXAMPLES.reports.find((r) => r.id === id) || null;
}
