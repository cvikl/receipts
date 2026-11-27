import type { SourceDocument } from "./documents";

/**
 * Synthetic sample documents. All companies, people and figures are invented
 * for the demo and do not refer to any real contract or party.
 */
export const SAMPLE_DOCUMENTS: SourceDocument[] = [
  {
    id: "msa-halden-marlow",
    title: "Master Services Agreement (Halden Freight / Marlow Data Systems)",
    text: `MASTER SERVICES AGREEMENT between Halden Freight Ltd ("Customer") and Marlow Data Systems Ltd ("Supplier"), dated 3 March 2025. This is a synthetic sample document.

1. Services. Supplier will provide route optimisation software, hosting and second-line support as described in Schedule A.

2. Term. This Agreement starts on the Effective Date and continues for an initial term of 24 months. It then renews automatically for successive 12 month periods unless either party gives notice of non-renewal.

3. Fees. Customer will pay a monthly subscription fee of EUR 18,500, invoiced monthly in advance and payable within 30 days of the invoice date.

4. Termination for convenience. Either party may terminate this Agreement for convenience by giving the other party at least 60 days written notice.

5. Termination for cause. Either party may terminate this Agreement immediately by written notice if the other party commits a material breach and fails to remedy it within 30 days of being asked to do so.

6. Limitation of liability. Each party's total liability under this Agreement in any contract year is capped at the total fees paid or payable in the 12 months before the event giving rise to the claim. The cap does not apply to breach of confidentiality or to death or personal injury caused by negligence.

7. Governing law. This Agreement is governed by the laws of England and Wales, and the courts of London have exclusive jurisdiction.`,
  },
  {
    id: "amendment-1",
    title: "Amendment No. 1 to the Master Services Agreement",
    text: `AMENDMENT No. 1 to the Master Services Agreement dated 3 March 2025 between Halden Freight Ltd and Marlow Data Systems Ltd. This is a synthetic sample document.

1. Effective date. This Amendment takes effect on 1 September 2025.

2. Termination for convenience. Clause 4 of the Agreement is replaced as follows: either party may terminate this Agreement for convenience by giving the other party at least 90 days written notice, and no such notice may be given during the first 12 months of the initial term.

3. Fees. From the effective date of this Amendment the monthly subscription fee is EUR 19,900.

4. All other terms of the Agreement remain unchanged and in full force.`,
  },
  {
    id: "dpa-halden-marlow",
    title: "Data Processing Addendum",
    text: `DATA PROCESSING ADDENDUM forming part of the Master Services Agreement between Halden Freight Ltd (controller) and Marlow Data Systems Ltd (processor). This is a synthetic sample document.

1. Scope. The processor processes driver names, vehicle locations and delivery addresses only to provide the Services.

2. Breach notification. The processor will notify the controller without undue delay and in any event within 48 hours after becoming aware of a personal data breach.

3. Sub-processors. The processor may engage the sub-processors listed in Annex 2. It will give the controller 30 days notice before adding a new sub-processor, and the controller may object on reasonable grounds.

4. Data location. Personal data is stored in data centres located in the European Economic Area.

5. Deletion. At the end of the Services the processor will delete all personal data within 60 days, unless law requires longer storage.`,
  },
];

export const SAMPLE_QUESTIONS = [
  "What notice period applies to termination for convenience?",
  "How quickly must a personal data breach be notified?",
  "What is the monthly subscription fee?",
  "Is liability capped?",
];
