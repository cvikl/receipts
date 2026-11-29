import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReportView } from "@/components/ReportView";
import { RootCheck } from "@/components/RootCheck";
import { exampleById } from "@/lib/report/examples";
import { loadReport } from "@/lib/report/store";
import { cachedById } from "@/lib/report/supabase";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const report = loadReport(id) || exampleById(id);
  if (!report) return { title: "Receipts" };
  const name = report.token?.symbol || report.token?.name || "A Solana token";
  return {
    title: `${name}: what they said, and what the chain says`,
    description: report.status === "claims" ? `${report.claims.length} promises checked against Solana at slot ${report.slot}.` : report.statusText,
  };
}

export default async function ReportPage({ params }: Props) {
  const { id } = await params;
  const report = loadReport(id) || exampleById(id) || (await cachedById(id));
  if (!report) notFound();
  return (
    <main>
      <section className="band solo">
        <article className="window">
          <div className="window-bar">
            <span className="dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <p className="caption">What they said, and what the chain says.</p>
            <span />
          </div>
          <div className="window-body">
            <ReportView report={report}>
              <RootCheck report={report} />
            </ReportView>
          </div>
        </article>
        <p className="page-report">
          <a className="btn ghost" href="/">
            Check another token
          </a>
        </p>
      </section>
    </main>
  );
}
