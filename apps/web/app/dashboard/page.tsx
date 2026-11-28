import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { allWebProgress, recentSessions, reportCardsFor, sessionCount, type SessionRow } from "@/lib/db";
import { dadSays, GRADE_LETTER, interviewHref, overview } from "@/lib/dashboard";
import { proSource } from "@/lib/plans";
import { MIN_GRADED } from "@/lib/reportcard";
import ShareButton from "./ShareButton";
import MemoryList from "./MemoryList";
import { DbMemoryStore } from "@/lib/interview";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

const MODE_LABEL: Record<string, string> = { talk: "Talk", again: "Again", sitdown: "Sit-down", topic: "One topic", job: "Job prep" };

const day = (d: Date) => new Date(d).toISOString().slice(0, 10);
const dollars = (micro: number) => `$${(Math.floor(Math.max(micro, 0) / 10_000) / 100).toFixed(2)}`;

function tierLabel(tier: string) {
  if (tier === "free") return "Free";
  if (tier.startsWith("key:")) return "Own key";
  return "Pro";
}

/** Grades for one session, keeping only the latest verdict per topic. */
function sessionGrades(s: SessionRow) {
  const byTopic = new Map<string, SessionRow["verdicts"][number]>();
  for (const v of Array.isArray(s.verdicts) ? s.verdicts : []) if (v && typeof v.topic === "string") byTopic.set(v.topic, v);
  return [...byTopic.values()];
}

export default async function DashboardPage() {
  const user = await currentUser();
  if (!user) redirect(`/api/auth/github?next=${encodeURIComponent("/dashboard")}`);

  const [progressRows, sessions, interviews, cards] = await Promise.all([
    allWebProgress(user.id),
    recentSessions(user.id, 30),
    sessionCount(user.id),
    reportCardsFor(user.id),
  ]);
  const memory = await new DbMemoryStore(user.id).load().catch(() => ({ habits: [] }));
  const cardFor = new Map(cards.map((c) => [c.repo, c.slug]));
  const o = overview(progressRows);
  const source = proSource(user);

  return (
    <>
      <h1>Welcome back, {user.login}.</h1>
      <p className="quote">&ldquo;{dadSays(o, interviews)}&rdquo;</p>

      <div className="row" style={{ marginBottom: 8 }}>
        <a className="btn" href="/interview">New interview</a>
        <a className="chip" href="/me">Your Dad settings</a>
        {o.due[0] ? (
          <a className="chip" href={interviewHref(o.due[0].repo, "again")}>Review {o.due.length} due topic{o.due.length === 1 ? "" : "s"}</a>
        ) : o.needsWork[0] ? (
          <a className="chip" href={interviewHref(o.needsWork[0].repo, "again")}>Redo what you got wrong</a>
        ) : null}
      </div>

      <div className="stats">
        <div className="stat sunken"><span className="stat-n">{interviews}</span><span className="stat-l">Interviews</span></div>
        <div className="stat sunken"><span className="stat-n">{o.graded}</span><span className="stat-l">Decisions graded</span></div>
        <div className="stat sunken">
          <span className="stat-n">{o.solidShare === null ? "--" : `${Math.round(o.solidShare * 100)}%`}</span>
          <span className="stat-l">Graded solid</span>
        </div>
        <div className="stat sunken">
          <span className="stat-n">{o.lastMock ? `${o.lastMock.score}/10` : "--"}</span>
          <span className="stat-l">Last sit-down</span>
        </div>
        <a className="stat sunken" href="/pro">
          <span className="stat-n">{source === "credit" ? dollars(user.creditMicroUsd) : source ? "Pro" : "Free"}</span>
          <span className="stat-l">{source === "credit" ? "Dad Pro credit" : source ? "Unlimited Pro" : "Plan (upgrade)"}</span>
        </a>
      </div>

      {o.due.length > 0 && (
        <section className="dash-section">
          <h2>Due for review</h2>
          <p className="muted">
            Spaced repetition: weak topics come back the next day, partial ones in 3 days, solid ones in a week, then 3 weeks, then 2 months.
          </p>
          <ul className="needs">
            {o.due.slice(0, 10).map((t) => (
              <li key={`${t.repo}/${t.topic}`} className={`verdict v-${t.status}`}>
                <div className="needs-head">
                  <span className="grade-name">{t.status.toUpperCase()}</span>
                  <b>{t.topic}</b>
                  <span className="muted small mono">{t.repo}</span>
                  <span className="muted small">due {t.due}</span>
                  <a className="small right" href={interviewHref(t.repo, "topic", t.topic)}>Review now</a>
                </div>
                {t.notes && <div className="muted small">{t.notes}</div>}
              </li>
            ))}
          </ul>
          {o.due.length > 10 && <p className="muted small">And {o.due.length - 10} more.</p>}
        </section>
      )}

      {o.needsWork.length > 0 && (
        <section className="dash-section">
          <h2>Needs work</h2>
          <p className="muted">Weakest first, across every repo. Not due yet, but you can drill them any time.</p>
          <ul className="needs">
            {o.needsWork.map((t) => (
              <li key={`${t.repo}/${t.topic}`} className={`verdict v-${t.status}`}>
                <div className="needs-head">
                  <span className="grade-name">{t.status.toUpperCase()}</span>
                  <b>{t.topic}</b>
                  <span className="muted small mono">{t.repo}</span>
                  <a className="small right" href={interviewHref(t.repo, "topic", t.topic)}>Drill this</a>
                </div>
                {t.notes && <div className="muted small">{t.notes}</div>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="dash-section">
        <h2>Repositories</h2>
        {o.repos.length === 0 ? (
          <p className="muted">No repos graded yet. <a href="/interview">Start your first interview</a>.</p>
        ) : (
          <div className="table-wrap">
            <table className="spec">
              <thead>
                <tr><th>Repository</th><th>Grades</th><th>Last sit-down</th><th>Last interview</th><th></th></tr>
              </thead>
              <tbody>
                {o.repos.map((r) => (
                  <tr key={r.repo}>
                    <th className="mono">{r.repo}</th>
                    <td className="mono">
                      <span className="g-solid">{r.solid} A</span>{"  "}
                      <span className="g-partial">{r.partial} C</span>{"  "}
                      <span className="g-weak">{r.weak} D</span>
                    </td>
                    <td className="mono">{r.lastMock ? `${r.lastMock.score}/10` : "--"}</td>
                    <td className="mono">{day(r.updatedAt)}</td>
                    <td>
                      <div className="row" style={{ gap: 12 }}>
                        <a href={interviewHref(r.repo, "talk")}>Continue</a>
                        {r.partial + r.weak > 0 && <a href={interviewHref(r.repo, "again")}>Redo weak</a>}
                        <a href={interviewHref(r.repo, "sitdown")}>Sit-down</a>
                        {cardFor.has(r.repo)
                          ? <a href={`/r/${cardFor.get(r.repo)}`}><b>Report card</b></a>
                          : <ShareButton repo={r.repo} enough={r.solid + r.partial + r.weak >= MIN_GRADED} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="dash-section">
        <h2>What Dad remembers about you</h2>
        <p className="muted">
          Habits Dad noticed across all your projects. He brings them up in new repos. <a href="/me">Edit what Dad knows and how he treats you</a>.
        </p>
        <MemoryList initial={memory.habits} />
      </section>

      <section className="dash-section">
        <h2>History</h2>
        <p className="muted">Dad&rsquo;s verdicts from each interview. Your answers and your code are never saved.</p>
        {sessions.length === 0 ? (
          <p className="muted">Nothing yet. Interviews you finish on the web show up here.</p>
        ) : (
          <div className="history">
            {sessions.map((s) => {
              const grades = sessionGrades(s);
              return (
                <details key={s.id} className="hist">
                  <summary>
                    <span className="mono hist-date">{day(s.startedAt)}</span>
                    <span className="mono hist-repo">{s.repo}</span>
                    <span className="small">{MODE_LABEL[s.mode] ?? s.mode}{s.hard ? ", hard" : ""}</span>
                    <span className="mono small hist-grades">
                      {grades.map((g, i) => <span key={i} className={`g-${g.status}`}>{GRADE_LETTER[g.status]}</span>)}
                      {grades.length === 0 && <span className="muted">no grades</span>}
                    </span>
                    <span className="mono small">{s.mockScore !== null ? `${s.mockScore}/10` : ""}</span>
                    <span className="muted small right">{tierLabel(s.tier)}</span>
                  </summary>
                  {grades.length > 0 ? (
                    <ul className="needs">
                      {grades.map((g, i) => (
                        <li key={i} className={`verdict v-${g.status}`}>
                          <span className="grade-name">{g.status.toUpperCase()}</span> <b>{g.topic}</b>
                          {g.notes && <div className="muted small">{g.notes}</div>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted small">Dad didn&rsquo;t grade anything in this one.</p>
                  )}
                </details>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
