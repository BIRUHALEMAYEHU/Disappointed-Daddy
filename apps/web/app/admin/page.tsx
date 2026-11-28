import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { currentUser } from "@/lib/auth";
import { adminStats } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", robots: { index: false, follow: false } };

const when = (d: Date) => new Date(d).toISOString().slice(0, 16).replace("T", " ");

/** Owner-only overview: sign-ups, interviews, money, how real interviews feel, and errors. */
export default async function AdminPage() {
  const user = await currentUser().catch(() => null);
  // Look exactly like a missing page to everyone else.
  if (!isAdmin(user)) notFound();
  const s = await adminStats();

  return (
    <>
      <h1>Admin.</h1>
      <p className="quote">&ldquo;Let&rsquo;s see how the family business is doing.&rdquo;</p>

      <div className="stats">
        <div className="stat sunken"><span className="stat-n">{s.users.total}</span><span className="stat-l">Users ({s.users.new1d} today, {s.users.new7d} this week)</span></div>
        <div className="stat sunken"><span className="stat-n">{s.interviews.today}</span><span className="stat-l">Interviews today ({s.interviews.week} this week)</span></div>
        <div className="stat sunken"><span className="stat-n">{s.interviews.activeUsers7d}</span><span className="stat-l">Active users, 7 days</span></div>
        <div className="stat sunken"><span className="stat-n">{Math.round(s.money.birr30d).toLocaleString("en")}</span><span className="stat-l">ETB, last 30 days ({Math.round(s.money.birrTotal).toLocaleString("en")} total, {s.money.payments} payments)</span></div>
        <div className="stat sunken"><span className="stat-n">{s.errorCount.day}</span><span className="stat-l">Errors today ({s.errorCount.week} this week)</span></div>
      </div>

      <section className="dash-section">
        <h2>Interviews by plan, last 7 days</h2>
        {s.tiers.length === 0 ? <p className="muted">None yet.</p> : (
          <p className="mono">{s.tiers.map((t) => `${t.tier === "key" ? "own key" : t.tier}: ${t.n}`).join("   ")}</p>
        )}
      </section>

      <section className="dash-section">
        <h2>How real it feels</h2>
        <p className="muted">By prompt version, so you can tell whether a change to Dad made things better.</p>
        <div className="table-wrap">
          <table className="spec">
            <thead><tr><th>Prompt version</th><th>Realism (1-5)</th><th>Ratings</th><th>Good / Off questions</th></tr></thead>
            <tbody>
              {[...new Set([...s.realism.map((r) => r.promptVersion), ...s.questions.map((q) => q.promptVersion)])].sort((a, b) => b - a).map((v) => {
                const r = s.realism.find((x) => x.promptVersion === v);
                const q = s.questions.find((x) => x.promptVersion === v);
                return (
                  <tr key={v}>
                    <th className="mono">v{v}</th>
                    <td className="mono">{r ? r.avg.toFixed(2) : "--"}</td>
                    <td className="mono">{r?.n ?? 0}</td>
                    <td className="mono">{q ? `${q.good} / ${q.bad}` : "--"}</td>
                  </tr>
                );
              })}
              {s.realism.length === 0 && s.questions.length === 0 && <tr><td colSpan={4} className="muted">No ratings yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <h3 style={{ margin: "24px 0 8px" }}>Latest comments</h3>
        {s.comments.length === 0 ? <p className="muted">None yet.</p> : (
          <ul className="needs">
            {s.comments.map((c, i) => (
              <li key={i} className={`verdict ${c.rating >= 4 ? "v-solid" : c.rating <= 2 ? "v-weak" : "v-partial"}`}>
                <div className="needs-head">
                  <span className="grade-name">{c.rating}/5</span>
                  <span className="muted small mono">{c.login} · {c.mode ?? "?"} · {c.tier ?? "?"} · {when(c.createdAt)}</span>
                </div>
                <div>{c.comment}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="dash-section">
        <h2>Recent errors</h2>
        <p className="muted">What broke and where. No conversation content is ever recorded. Bad keys, limits and empty credit aren&rsquo;t errors and don&rsquo;t show here.</p>
        {s.errors.length === 0 ? <p className="muted">Nothing broke. Suspicious.</p> : (
          <div className="table-wrap">
            <table className="spec">
              <thead><tr><th>When (UTC)</th><th>Where</th><th>What</th><th>User</th></tr></thead>
              <tbody>
                {s.errors.map((e, i) => (
                  <tr key={i}>
                    <th className="mono small">{when(e.createdAt)}</th>
                    <td className="mono small">{e.source === "client" ? "browser " : ""}{e.route}</td>
                    <td className="small">{e.message}{e.digest ? <span className="muted"> ({e.digest})</span> : null}</td>
                    <td className="mono small">{e.login ?? "--"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
