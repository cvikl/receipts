import { notFound, redirect } from "next/navigation";

import { EXAMPLES } from "@/lib/report/examples";
import { latestForMint } from "@/lib/report/store";

export const dynamic = "force-dynamic";

/** The shareable address of a token: /t/<mint> opens the latest report for that mint. */
export default async function TokenPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const id = latestForMint(mint) || EXAMPLES.reports.find((r) => r.token?.mint === mint)?.id;
  if (!id) notFound();
  redirect(`/r/${id}`);
}
