"use client";

import { useState } from "react";

interface RepoGrades {
  repo: string;
  topics: { topic: string; status: "solid" | "partial" | "weak"; notes: string }[];
}

const LETTER = { solid: "A", partial: "C", weak: "D" } as const;

/** Lets the user delete grades Dad keeps: one topic, or a whole repo. */
export default function GradesManager({ initial }: { initial: RepoGrades[] }) {
  const [repos, setRepos] = useState(initial);
  const [error, setError] = useState("");

  async function remove(repo: string, topic?: string) {
    if (!topic && !window.confirm(`Delete all of Dad's grades for ${repo}? Spaced repetition for it starts over.`)) return;
    setError("");
    const res = await fetch("/api/progress", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ repo, topic }) }).catch(() => null);
    if (!res?.ok) return setError("Couldn't delete. Try again.");
    setRepos((rs) =>
      topic ? rs.map((r) => (r.repo === repo ? { ...r, topics: r.topics.filter((t) => t.topic !== topic) } : r)) : rs.filter((r) => r.repo !== repo),
    );
  }

  if (!repos.length) return <p className="muted">No grades yet.</p>;
  return (
    <div className="history">
      {repos.map((r) => (
        <details key={r.repo} className="hist">
          <summary>
            <span className="mono hist-repo">{r.repo}</span>
            <span className="muted small">{r.topics.length} graded decision{r.topics.length === 1 ? "" : "s"}</span>
            <button className="link small right" onClick={(e) => { e.preventDefault(); remove(r.repo); }}>Delete all</button>
          </summary>
          {r.topics.length ? (
            <ul className="needs">
              {r.topics.map((t) => (
                <li key={t.topic} className={`verdict v-${t.status}`}>
                  <div className="needs-head">
                    <span className="grade-name">{LETTER[t.status]}</span>
                    <b>{t.topic}</b>
                    <button className="link small right" onClick={() => remove(r.repo, t.topic)}>Delete</button>
                  </div>
                  {t.notes && <div className="muted small">{t.notes}</div>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No topics left.</p>
          )}
        </details>
      ))}
      {error && <p className="error small" style={{ padding: "8px 16px" }}>{error}</p>}
    </div>
  );
}
