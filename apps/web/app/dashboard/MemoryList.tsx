"use client";

import { useState } from "react";

interface Habit {
  text: string;
  kind: "weakness" | "strength";
  seen: number;
  last: string;
  project?: string;
}

/** What Dad remembers across projects, with a way to make him forget. */
export default function MemoryList({ initial }: { initial: Habit[] }) {
  const [habits, setHabits] = useState(initial);
  const [error, setError] = useState("");

  async function forget(body: { text: string } | { all: true }) {
    setError("");
    const res = await fetch("/api/memory", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!res?.ok) return setError("Couldn't update the memory. Try again.");
    setHabits((h) => ("all" in body ? [] : h.filter((x) => x.text !== body.text)));
  }

  if (!habits.length) {
    return <p className="muted">Nothing yet. After a few interviews Dad notes habits he spots, like explaining <i>what</i> but never <i>why</i>. Never code.</p>;
  }
  return (
    <>
      <ul className="needs">
        {habits.map((h) => (
          <li key={h.text} className={`verdict ${h.kind === "strength" ? "v-solid" : "v-weak"}`}>
            <div className="needs-head">
              <span className="grade-name">{h.kind === "strength" ? "STRENGTH" : "HABIT"}</span>
              <span style={{ color: "var(--ink)" }}>{h.text}</span>
              <button className="link small right" onClick={() => forget({ text: h.text })}>Forget</button>
            </div>
            <div className="muted small">Noticed {h.seen} time{h.seen === 1 ? "" : "s"}, last on {h.last}{h.project ? ` in ${h.project}` : ""}</div>
          </li>
        ))}
      </ul>
      <p className="small" style={{ marginTop: 10 }}>
        <button className="link" onClick={() => window.confirm("Make Dad forget everything he noticed about you?") && forget({ all: true })}>Forget everything</button>
        {error && <span className="error"> {error}</span>}
      </p>
    </>
  );
}
