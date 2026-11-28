"use client";

import { useState } from "react";

/** Download everything, clear the history list, or make Dad forget everything. */
export default function DataControls() {
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState("");

  async function clearHistory() {
    if (!window.confirm("Clear your interview history? Grades and memories stay.")) return;
    const res = await fetch("/api/history", { method: "DELETE" }).catch(() => null);
    setStatus(res?.ok ? "History cleared." : "Couldn't clear it. Try again.");
  }

  async function forgetAll() {
    const res = await fetch("/api/forget", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: "forget" }) }).catch(() => null);
    if (!res?.ok) return setStatus("Couldn't do that. Try again.");
    window.location.href = "/dashboard";
  }

  return (
    <div className="card stack">
      <div className="row">
        <a className="chip" href="/api/export" download>Download everything (JSON)</a>
        <button className="chip" onClick={clearHistory}>Clear interview history</button>
      </div>
      <div className="stack" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
        <span className="label" style={{ margin: 0 }}>Make Dad forget everything</span>
        <p className="muted small" style={{ margin: 0 }}>
          Deletes all grades, history, memories, settings, report cards and ratings. Your account, Dad Pro credit and payment
          records stay. This can&rsquo;t be undone. Type <b>forget</b> to confirm.
        </p>
        <div className="row">
          <input className="field" style={{ maxWidth: 200 }} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="forget" aria-label="Type forget to confirm" />
          <button className="btn" disabled={confirm.trim().toLowerCase() !== "forget"} onClick={forgetAll}>Forget everything</button>
        </div>
      </div>
      {status && <p className="small" role="status" style={{ margin: 0 }}>{status}</p>}
    </div>
  );
}
