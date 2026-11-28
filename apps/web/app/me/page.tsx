import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { allWebProgress, loadPrefs } from "@/lib/db";
import { DbMemoryStore } from "@/lib/interview";
import { normalizePrefs } from "@/lib/prefs";
import MemoryList from "../dashboard/MemoryList";
import DataControls from "./DataControls";
import GradesManager from "./GradesManager";
import PrefsForm from "./PrefsForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your Dad" };

type Status = "solid" | "partial" | "weak";

export default async function YourDadPage() {
  const user = await currentUser();
  if (!user) redirect(`/api/auth/github?next=${encodeURIComponent("/me")}`);

  const [prefs, memory, progress] = await Promise.all([
    loadPrefs(user.id).then(normalizePrefs, () => normalizePrefs(null)),
    new DbMemoryStore(user.id).load().catch(() => ({ habits: [] })),
    allWebProgress(user.id),
  ]);
  const grades = progress.map((row) => {
    const topics = (row.data as { topics?: Record<string, { status?: string; notes?: string }> } | null)?.topics ?? {};
    return {
      repo: row.repo,
      topics: Object.entries(topics)
        .filter(([, t]) => t?.status === "solid" || t?.status === "partial" || t?.status === "weak")
        .map(([topic, t]) => ({ topic, status: t.status as Status, notes: typeof t.notes === "string" ? t.notes : "" })),
    };
  });

  return (
    <>
      <h1>Your Dad.</h1>
      <p className="quote">&ldquo;You can change how I talk to you. You can&rsquo;t change how I grade you.&rdquo;</p>

      <section className="dash-section">
        <h2>How Dad treats you</h2>
        <p className="muted">
          These change Dad&rsquo;s delivery in your web interviews: difficulty, help, tone and length. The grading standard is the
          same for everyone, so grades and report cards stay comparable. You can also adjust these right after rating an interview.
        </p>
        <PrefsForm initial={prefs} />
      </section>

      <section className="dash-section">
        <h2>What Dad remembers about you</h2>
        <p className="muted">Habits Dad noticed across your projects, plus anything you tell him. He reads these at the start of every interview.</p>
        <MemoryList initial={memory.habits} editable />
      </section>

      <section className="dash-section">
        <h2>Grades Dad keeps</h2>
        <p className="muted">Per repo. Deleting a grade also removes it from spaced repetition. Published report cards don&rsquo;t change until you update them.</p>
        <GradesManager initial={grades} />
      </section>

      <section className="dash-section">
        <h2>Your data</h2>
        <p className="muted">
          Dad never stores your code or your answers: only grades, his one-line notes, memories, your settings and ratings.
          CLI and VS Code interviews keep theirs on your own computer instead (run <code>dad memory</code>).
        </p>
        <DataControls />
      </section>
    </>
  );
}
