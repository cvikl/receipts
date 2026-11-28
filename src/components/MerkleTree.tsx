"use client";

import { hashNode } from "@/lib/merkle";
import type { LeafKind } from "@/lib/receipt";

type Props = { leaves: { kind: LeafKind; hash: string }[]; badLeaves?: Set<number> };

/** Draws the receipt's Merkle tree, leaves at the bottom, root at the top. */
export function MerkleTree({ leaves, badLeaves }: Props) {
  if (leaves.length === 0) return null;
  // Build levels, tracking which leaves feed each node so bad leaves taint their path.
  type N = { hash: string; from: number[]; bad: boolean };
  const levels: N[][] = [leaves.map((l, i) => ({ hash: l.hash, from: [i], bad: badLeaves?.has(i) ?? false }))];
  while (levels[levels.length - 1].length > 1) {
    const prev = levels[levels.length - 1];
    const next: N[] = [];
    for (let i = 0; i < prev.length; i += 2) {
      if (i + 1 < prev.length) {
        next.push({ hash: hashNode(prev[i].hash, prev[i + 1].hash), from: [...prev[i].from, ...prev[i + 1].from], bad: prev[i].bad || prev[i + 1].bad });
      } else next.push(prev[i]);
    }
    levels.push(next);
  }
  const drawLevel = new Map<N, number>();
  levels.forEach((level, li) => level.forEach((n) => { if (!drawLevel.has(n)) drawLevel.set(n, li); }));
  const W = 520;
  const rowH = 58;
  const H = levels.length * rowH + 16;
  const pos = (lvl: number, n: N) => {
    const xs = n.from.map((i) => ((i + 0.5) / leaves.length) * W);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: H - 30 - lvl * rowH };
  };
  const boxW = Math.min(78, (W / leaves.length) * 0.9);
  const kindLabel: Record<LeafKind, string> = { question: "question", answer: "answer", meta: "model", document: "doc", source: "source" };

  return (
    <svg className="tree" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Merkle tree of the receipt">
      {levels.slice(1).map((level, li) =>
        level.map((n, ni) => {
          const p = pos(li + 1, n);
          const children = levels[li].filter((c) => c.from.every((f) => n.from.includes(f)));
          return children
            .filter((c) => c !== n)
            .map((c, ci) => {
              const q = pos(drawLevel.get(c) ?? li, c);
              return <line key={`${li}-${ni}-${ci}`} x1={p.x} y1={p.y + 11} x2={q.x} y2={q.y - 11} />;
            });
        }),
      )}
      {levels.map((level, li) =>
        level.map((n, ni) => {
          if (drawLevel.get(n) !== li) return null; // carried-up node, drawn at its own level
          const p = pos(li, n);
          const isRoot = li === levels.length - 1;
          const kind = li === 0 ? leaves[n.from[0]].kind : null;
          const cls = ["node", isRoot ? "root" : "", kind === "source" ? "leaf-source" : "", n.bad ? "bad" : ""].join(" ");
          return (
            <g key={`${li}-${ni}`}>
              <rect className={cls} x={p.x - boxW / 2} y={p.y - 11} width={boxW} height={22} rx={5} />
              <text x={p.x} y={p.y + 3.5} textAnchor="middle">
                {n.hash.slice(0, boxW > 60 ? 8 : 5)}
              </text>
              {kind && (
                <text x={p.x} y={p.y + 25} textAnchor="middle">
                  {kindLabel[kind]}
                </text>
              )}
              {isRoot && (
                <text x={p.x} y={p.y - 16} textAnchor="middle">
                  root
                </text>
              )}
            </g>
          );
        }),
      )}
    </svg>
  );
}
