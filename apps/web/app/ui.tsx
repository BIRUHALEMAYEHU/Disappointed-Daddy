/** Shared visual pieces: fridge-magnet lettering, grade magnets and Dad's face. */

/** Deterministic little tilts, so magnets look hand-placed but never shift between renders. */
const TILTS = [-6, 4, -2, 7, -4, 3, -7, 5, -3, 6];
const LIFTS = [0, -0.04, 0.03, -0.02, 0.05, 0, -0.03, 0.02];

/**
 * Text spelled in fridge magnets. Screen readers get the plain text; the letters are decoration.
 * `as` picks the element (h1 for page titles).
 */
export function Magnets({ text, as: Tag = "span", className = "", id }: { text: string; as?: "h1" | "h2" | "span"; className?: string; id?: string }) {
  let n = 0;
  return (
    <Tag className={`magnets ${className}`} aria-label={text} id={id}>
      {text.split(" ").map((word, w) => (
        <span className="word" key={w} aria-hidden="true">
          {[...word].map((ch, i) => {
            const k = n++;
            return (
              <span
                key={i}
                className={`magnet magnet-${(k % 4) + 1}`}
                style={{ "--t": `${TILTS[k % TILTS.length]}deg`, "--y": `${LIFTS[k % LIFTS.length]}em` } as React.CSSProperties}
              >
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </Tag>
  );
}

const LETTER = { solid: "A", partial: "C", weak: "D" } as const;

/** A round grade magnet: A (solid), C (partial) or D (weak). */
export function GradeMagnet({ status, label }: { status: "solid" | "partial" | "weak"; label?: string }) {
  return (
    <span className={`grade-magnet g-${status}`} title={label ?? status} aria-label={`Grade ${LETTER[status]} (${status})`}>
      {LETTER[status]}
    </span>
  );
}

/** Dad: glasses, a moustache and an eyebrow permanently raised in mild disappointment. */
export function DadFace({ size = 44, mood = "dad" }: { size?: number; mood?: "dad" | "daddy" }) {
  return (
    <svg className="dad-face" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={mood === "daddy" ? "Daddy" : "Dad"}>
      <circle cx="32" cy="32" r="31" fill={mood === "daddy" ? "#e4483d" : "#2f7be0"} />
      <path d="M14 26c0-12 8-18 18-18s18 6 18 18c-3-6-9-8-18-8s-15 2-18 8z" fill="#1d2b4f" />
      <ellipse cx="32" cy="36" rx="15" ry="16" fill="#f6c9a0" />
      <path d="M17 27c0-6 6-10 15-10s15 4 15 10c-4-3-9-4-15-4s-11 1-15 4z" fill="#1d2b4f" />
      <circle cx="25.5" cy="34" r="5.2" fill="none" stroke="#1d2b4f" strokeWidth="2.2" />
      <circle cx="38.5" cy="34" r="5.2" fill="none" stroke="#1d2b4f" strokeWidth="2.2" />
      <path d="M30.7 34h2.6" stroke="#1d2b4f" strokeWidth="2.2" />
      <circle cx="25.5" cy="34.5" r="1.6" fill="#1d2b4f" />
      <circle cx="38.5" cy="34.5" r="1.6" fill="#1d2b4f" />
      <path d="M20.5 26.5l9 1.2" stroke="#1d2b4f" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M34.5 26.2l8.5-2.8" stroke="#1d2b4f" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M23 44.5c3-3 6-3 9-1.2 3-1.8 6-1.8 9 1.2-3 1.6-6 1.8-9 .4-3 1.4-6 1.2-9-.4z" fill="#1d2b4f" />
      <path d="M28 49.5c2.5 1 5.5 1 8 0" stroke="#b5714b" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}
