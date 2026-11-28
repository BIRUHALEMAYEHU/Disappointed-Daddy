import { parseGithubRepo } from "@disappointed-dad/core";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { deleteRepoProgress, deleteTopic } from "@/lib/db";
import { DbProgressStore } from "@/lib/interview";

export const runtime = "nodejs";

/** Report card for one repo (web interviews). */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const parsed = parseGithubRepo(new URL(req.url).searchParams.get("repo") ?? "");
  if (!parsed) return Response.json({ error: "Invalid repo." }, { status: 400 });
  const progress = await new DbProgressStore(user.id, `${parsed.owner}/${parsed.repo}`.toLowerCase()).load();
  return Response.json(progress);
}

/** Deletes the grades for a whole repo ({ repo }) or for one topic ({ repo, topic }). */
export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { repo?: unknown; topic?: unknown } | null;
  const parsed = typeof body?.repo === "string" ? parseGithubRepo(body.repo) : null;
  if (!parsed) return Response.json({ error: "Invalid repo." }, { status: 400 });
  const repo = `${parsed.owner}/${parsed.repo}`.toLowerCase();
  if (body?.topic === undefined) await deleteRepoProgress(user.id, repo);
  else if (typeof body.topic === "string" && body.topic.length <= 200) await deleteTopic(user.id, repo, body.topic);
  else return Response.json({ error: "Invalid topic." }, { status: 400 });
  return Response.json({ ok: true });
}
