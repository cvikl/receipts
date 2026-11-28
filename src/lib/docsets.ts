import type { SourceDocument } from "./documents";
import { SAMPLE_DOCUMENTS, SAMPLE_QUESTIONS } from "./samples";
import { GDPR_DOCUMENTS, GDPR_SOURCES } from "./samples-gdpr";

export type DocumentSet = {
  id: string;
  name: string;
  /** "public" is real published text, "synthetic" is invented for the demo. */
  kind: "public" | "synthetic";
  note: string;
  documents: SourceDocument[];
  questions: string[];
  /** For public sets: where each document can be read and compared. */
  sources?: Record<string, { heading: string; url: string }>;
};

export const GDPR_QUESTIONS = [
  "How quickly must a personal data breach be notified to the supervisory authority?",
  "Within what period must the controller provide information on action taken on a request?",
  "What administrative fines apply for infringements, up to what amount?",
  "When is communication of a breach to the data subject not required?",
  "When must the processor notify the controller of a personal data breach?",
  "On which grounds can a data subject obtain erasure of personal data?",
  "Can the controller charge a fee for manifestly unfounded or excessive requests?",
  "What must the notification of a personal data breach describe?",
  "What should be given due regard when deciding the amount of an administrative fine?",
  "What happens when the controller has made the personal data public and must erase it?",
];

export const DOCUMENT_SETS: DocumentSet[] = [
  {
    id: "gdpr",
    name: "EU data protection law (GDPR, five articles)",
    kind: "public",
    note: "Regulation (EU) 2016/679, Articles 12, 17, 33, 34 and 83, English text as adopted, from legislation.gov.uk.",
    documents: GDPR_DOCUMENTS,
    questions: GDPR_QUESTIONS,
    sources: GDPR_SOURCES,
  },
  {
    id: "contract",
    name: "Contract pack (invented sample)",
    kind: "synthetic",
    note: "A services agreement, an amendment and a data processing addendum. All parties and figures are invented.",
    documents: SAMPLE_DOCUMENTS,
    questions: SAMPLE_QUESTIONS,
  },
];

export const DEFAULT_SET = DOCUMENT_SETS[0];

/** Finds the set a receipt was made over, by the ids of the documents it cites. */
export function setForDocIds(docIds: string[]): DocumentSet | null {
  return DOCUMENT_SETS.find((s) => docIds.every((id) => s.documents.some((d) => d.id === id))) ?? null;
}
