"use client";

import { useState } from "react";
import { DEFAULT_PREFS, MAX_ABOUT, TARGETS, type Prefs } from "@/lib/prefs";

type Axis = "strictness" | "hints" | "humor" | "length";
const AXES: { key: Axis; label: string; options: [string, string][] }[] = [
  { key: "strictness", label: "How hard", options: [["gentle", "Gentler"], ["normal", "Normal"], ["tough", "Tougher"]] },
  { key: "hints", label: "Hints", options: [["early", "Help me sooner"], ["normal", "Normal"], ["late", "Make me work for it"]] },
  { key: "humor", label: "Character", options: [["less", "Mostly straight"], ["normal", "Normal"], ["more", "Full Dad"]] },
  { key: "length", label: "Message length", options: [["short", "Short"], ["normal", "Normal"], ["detailed", "More detail"]] },
];

/** Settings for how Dad runs your interviews. Grading standards never change; only the delivery does. */
export default function PrefsForm({ initial }: { initial: Prefs }) {
  const [p, setP] = useState(initial);
  const [status, setStatus] = useState("");

  async function save(next: Prefs) {
    setStatus("Saving…");
    const res = await fetch("/api/prefs", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefs: next }) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { prefs?: Prefs; summary?: string; error?: string } | undefined;
    if (!res?.ok || !data?.prefs) return setStatus(data?.error ?? "Couldn't save. Try again.");
    setP(data.prefs);
    setStatus(`Saved. Next interview: ${data.summary}.`);
  }

  return (
    <form className="card stack" onSubmit={(e) => { e.preventDefault(); save(p); }}>
      {AXES.map((a) => (
        <div key={a.key} className="pref-row">
          <span className="label">{a.label}</span>
          <div className="modes">
            {a.options.map(([v, label]) => (
              <button type="button" key={v} className={`chip ${p[a.key] === v ? "on" : ""}`} aria-pressed={p[a.key] === v} onClick={() => setP({ ...p, [a.key]: v } as Prefs)}>{label}</button>
            ))}
          </div>
        </div>
      ))}
      <div className="pref-row">
        <span className="label">Preparing for</span>
        <div className="modes">
          <button type="button" className={`chip ${p.target === null ? "on" : ""}`} aria-pressed={p.target === null} onClick={() => setP({ ...p, target: null })}>Not sure</button>
          {TARGETS.map((t) => (
            <button type="button" key={t} className={`chip ${p.target === t ? "on" : ""}`} aria-pressed={p.target === t} onClick={() => setP({ ...p, target: t })}>{t[0].toUpperCase() + t.slice(1)}</button>
          ))}
        </div>
      </div>
      <label>
        <span className="label">Anything Dad should know about you</span>
        <textarea
          className="field"
          rows={3}
          maxLength={MAX_ABOUT}
          placeholder="e.g. Self-taught, first backend job search. Interviewing for fintech roles in March. I freeze on scaling questions."
          value={p.about}
          onChange={(e) => setP({ ...p, about: e.target.value })}
        />
        <span className="muted small">{p.about.length}/{MAX_ABOUT}. Dad reads this at the start of every web interview. Don&rsquo;t put secrets here.</span>
      </label>
      <div className="row">
        <button className="btn" type="submit">Save settings</button>
        <button type="button" className="link small" onClick={() => save(DEFAULT_PREFS)}>Reset to standard Dad</button>
        {status && <span className="small" role="status">{status}</span>}
      </div>
    </form>
  );
}
