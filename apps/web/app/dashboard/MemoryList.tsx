"use client";

import { useState, type FormEvent } from "react";

export interface Habit {
  text: string;
  kind: "weakness" | "strength";
  seen: number;
  last: string;
  project?: string;
}

const MAX = 140;

async function call(method: "PUT" | "DELETE", body: object) {
  const res = await fetch("/api/memory", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const data = (await res?.json().catch(() => ({}))) as { habits?: Habit[]; error?: string } | undefined;
  return { ok: Boolean(res?.ok), habits: data?.habits, error: data?.error ?? "Something went wrong. Try again." };
}

/** What Dad remembers across projects. `editable` adds add/edit controls (the "Your Dad" page). */
export default function MemoryList({ initial, editable = false }: { initial: Habit[]; editable?: boolean }) {
  const [habits, setHabits] = useState(initial);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ text: "", kind: "weakness" as Habit["kind"] });
  const [adding, setAdding] = useState(false);

  async function forget(body: { text: string } | { all: true }) {
    setError("");
    const r = await call("DELETE", body);
    if (!r.ok) return setError(r.error);
    setHabits((h) => ("all" in body ? [] : h.filter((x) => x.text !== body.text)));
  }

  async function save(e: FormEvent, old: string | null) {
    e.preventDefault();
    setError("");
    const r = await call("PUT", old ? { action: "edit", old, ...draft } : { action: "add", ...draft });
    if (!r.ok || !r.habits) return setError(r.error);
    setHabits(r.habits);
    setEditing(null);
    setAdding(false);
    setDraft({ text: "", kind: "weakness" });
  }

  const form = (old: string | null) => (
    <form className="stack mem-form" style={{ gap: 8 }} onSubmit={(e) => save(e, old)}>
      <input
        className="field"
        autoFocus
        maxLength={MAX}
        minLength={8}
        required
        placeholder="e.g. Preparing for system design rounds; struggles to put numbers on scale"
        value={draft.text}
        onChange={(e) => setDraft({ ...draft, text: e.target.value })}
      />
      <div className="row">
        <button type="button" className={`chip ${draft.kind === "weakness" ? "on" : ""}`} onClick={() => setDraft({ ...draft, kind: "weakness" })}>Something to work on</button>
        <button type="button" className={`chip ${draft.kind === "strength" ? "on" : ""}`} onClick={() => setDraft({ ...draft, kind: "strength" })}>A strength</button>
        <button className="btn" type="submit">Save</button>
        <button type="button" className="link small" onClick={() => { setEditing(null); setAdding(false); }}>Cancel</button>
        <span className="muted small right">{draft.text.length}/{MAX}</span>
      </div>
    </form>
  );

  return (
    <>
      {habits.length === 0 && !adding && (
        <p className="muted">Nothing yet. After a few interviews Dad notes habits he spots, like explaining <i>what</i> but never <i>why</i>. Never code.</p>
      )}
      {habits.length > 0 && (
        <ul className="needs">
          {habits.map((h) =>
            editing === h.text ? (
              <li key={h.text} className="verdict">{form(h.text)}</li>
            ) : (
              <li key={h.text} className={`verdict ${h.kind === "strength" ? "v-solid" : "v-weak"}`}>
                <div className="needs-head">
                  <span className="grade-name">{h.kind === "strength" ? "Strength" : "Habit"}</span>
                  <span style={{ color: "var(--ink)" }}>{h.text}</span>
                  <span className="row right" style={{ gap: 12 }}>
                    {editable && <button className="link small" onClick={() => { setEditing(h.text); setDraft({ text: h.text, kind: h.kind }); }}>Edit</button>}
                    <button className="link small" onClick={() => forget({ text: h.text })}>Forget</button>
                  </span>
                </div>
                <div className="muted small">
                  {h.project === "added by you" ? "Added by you" : `Noticed ${h.seen} time${h.seen === 1 ? "" : "s"}, last on ${h.last}${h.project ? ` in ${h.project}` : ""}`}
                </div>
              </li>
            ),
          )}
        </ul>
      )}
      {adding && <div className="verdict" style={{ marginTop: 8 }}>{form(null)}</div>}
      <p className="small row" style={{ marginTop: 10, gap: 16 }}>
        {editable && !adding && <button className="chip" onClick={() => { setAdding(true); setEditing(null); setDraft({ text: "", kind: "weakness" }); }}>Tell Dad something</button>}
        {habits.length > 0 && (
          <button className="link" onClick={() => window.confirm("Make Dad forget everything he noticed about you?") && forget({ all: true })}>Forget all memories</button>
        )}
        {error && <span className="error">{error}</span>}
      </p>
    </>
  );
}
