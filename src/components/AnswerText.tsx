"use client";

type Props = { text: string; active?: number | null; onHover?: (n: number | null) => void };

/** Renders an answer and turns [n] markers into citation chips. */
export function AnswerText({ text, active, onHover }: Props) {
  const parts = text.split(/(\[\d+\])/g);
  return (
    <p className="answer">
      {parts.map((part, i) => {
        const m = /^\[(\d+)\]$/.exec(part);
        if (!m) return <span key={i}>{part}</span>;
        const n = Number(m[1]);
        return (
          <button
            key={i}
            type="button"
            className={`cite${active === n ? " on" : ""}`}
            onMouseEnter={() => onHover?.(n)}
            onMouseLeave={() => onHover?.(null)}
            onFocus={() => onHover?.(n)}
            onBlur={() => onHover?.(null)}
            aria-label={`source ${n}`}
          >
            {n}
          </button>
        );
      })}
    </p>
  );
}
