import { parseGithubRepo } from "@disappointed-dad/core";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { deleteReportCard, loadWebProgress, upsertReportCard } from "@/lib/db";
import { randomToken } from "@/lib/crypto";
import { buildCard, MIN_GRADED } from "@/lib/reportcard";

export const runtime = "nodejs";

async function repoFrom(req: Request): Promise<string | null> {
  const body = (await req.json().catch(() => null)) as { repo?: unknown } | null;
  const parsed = typeof body?.repo === "string" ? parseGithubRepo(body.repo) : null;
  return parsed ? `${parsed.owner}/${parsed.repo}`.toLowerCase() : null;
}

/** Publishes (or refreshes) the signed-in user's report card for one repo. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const repo = await repoFrom(req);
  if (!repo) return Response.json({ error: "Invalid repo." }, { status: 400 });

  const card = buildCard(await loadWebProgress(user.id, repo));
  if (!card) {
    return Response.json({ error: `Dad needs at least ${MIN_GRADED} graded decisions on this repo before he'll sign a report card.` }, { status: 400 });
  }
  const slug = await upsertReportCard({ slug: randomToken(8), userId: user.id, login: user.login, repo, data: card });
  return Response.json({ slug });
}

/** Takes a report card down. Its link and badge stop working. */
export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const repo = await repoFrom(req);
  if (!repo) return Response.json({ error: "Invalid repo." }, { status: 400 });
  await deleteReportCard(user.id, repo);
  return Response.json({ ok: true });
}
