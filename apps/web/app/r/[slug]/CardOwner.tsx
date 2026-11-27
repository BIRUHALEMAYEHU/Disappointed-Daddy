"use client";

import { useState } from "react";

/** Controls only the card's owner sees: copy the badge, refresh the grades, or take the card down. */
export default function CardOwner({ repo, url }: { repo: string; url: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const markdown = `[![Disappointed Dad report card](${url}/badge.svg)](${url})`;

  async function call(method: "POST" | "DELETE") {
    if (method === "DELETE" && !window.confirm("Take this report card down? The link and the badge will stop working.")) return;
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/share", { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ repo }) }).catch(() => null);
    setBusy(false);
    const data = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    if (!res?.ok) return setMsg(data?.error ?? "Something went wrong.");
    if (method === "DELETE") window.location.href = "/dashboard";
    else window.location.reload();
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMsg(`${what} copied.`);
    } catch {
      setMsg("Couldn't copy. Select the text and copy it yourself.");
    }
  }

  return (
    <div className="card stack no-print">
      <strong>This is your card</strong>
      <p className="muted small" style={{ margin: 0 }}>Anyone with the link can see it. It doesn&rsquo;t change by itself: press Update after more interviews.</p>
      <div className="row">
        <button className="btn" onClick={() => copy(url, "Link")} disabled={busy}>Copy link</button>
        <button className="chip" onClick={() => call("POST")} disabled={busy}>Update grades</button>
        <button className="link small" onClick={() => call("DELETE")} disabled={busy}>Take it down</button>
      </div>
      <span className="label" style={{ margin: "8px 0 0" }}>README badge</span>
      <div className="cmd" style={{ maxWidth: "none" }}>
        <code className="no-prompt">{markdown}</code>
        <button className="chip" onClick={() => copy(markdown, "Badge")}>Copy</button>
      </div>
      {msg && <p className="small" role="status" style={{ margin: 0 }}>{msg}</p>}
    </div>
  );
}
