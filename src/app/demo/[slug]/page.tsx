import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DEMO_PROJECTS, demoProject } from "@/lib/demo-projects";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return DEMO_PROJECTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = demoProject((await params).slug);
  return { title: p ? `${p.name} (test page)` : "Test page", robots: { index: false } };
}

export default async function DemoProjectPage({ params }: Props) {
  const p = demoProject((await params).slug);
  if (!p) notFound();
  return (
    <main>
      <section className="frame testpage">
        <p className="testpage-flag">Test page. Written by the Receipts team for a test token on Solana devnet, to show how a report reads. This is not a real project and the token has no value.</p>
        <h1>
          {p.name} (${p.symbol})
        </h1>
        <p className="lede">{p.tagline}</p>
        <ul>
          {p.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mono">Token address: {p.mint}</p>
        {p.program ? <p className="mono">Program address: {p.program}</p> : null}
        <p>
          <a className="btn" href={`/?check=${encodeURIComponent(`https://receipts.vantapointlabs.com/demo/${p.slug}`)}`}>
            Check these promises
          </a>
        </p>
      </section>
    </main>
  );
}
