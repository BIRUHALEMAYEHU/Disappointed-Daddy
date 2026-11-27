"use client";

import { useState } from "react";

/** Publishes the report card for a repo, then opens it. */
export default function ShareButton({ repo, enough }: { repo: string; enough: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!enough) return <span className="muted small" title="Dad needs at least 3 graded decisions">Share (needs 3 grades)</span>;
  async function share() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ repo }) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { slug?: string; error?: string } | undefined;
    if (res?.ok && data?.slug) return void (window.location.href = `/r/${data.slug}`);
    setBusy(false);
    setError(data?.error ?? "Couldn't create the card.");
  }
  return (
    <>
      <button className="link" style={{ color: "var(--ink)" }} onClick={share} disabled={busy}>{busy ? "Signing…" : "Share report card"}</button>
      {error && <span className="error small">{error}</span>}
    </>
  );
}
