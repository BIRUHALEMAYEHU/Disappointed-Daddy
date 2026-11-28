import { currentUser, isSameOrigin } from "@/lib/auth";
import { loadPrefs, savePrefs } from "@/lib/db";
import { applyAdjustment, describePrefs, isAdjustment, normalizePrefs } from "@/lib/prefs";

export const runtime = "nodejs";

/** Saves all settings at once (from the "Your Dad" page). */
export async function PUT(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { prefs?: unknown } | null;
  if (!body?.prefs || typeof body.prefs !== "object") return Response.json({ error: "Invalid settings." }, { status: 400 });
  const prefs = normalizePrefs(body.prefs);
  await savePrefs(user.id, prefs);
  return Response.json({ prefs, summary: describePrefs(prefs) });
}

/** One quick adjustment after rating an interview, e.g. { adjust: "too_easy" }. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { adjust?: unknown } | null;
  if (!isAdjustment(body?.adjust)) return Response.json({ error: "Invalid adjustment." }, { status: 400 });
  const prefs = applyAdjustment(normalizePrefs(await loadPrefs(user.id)), body.adjust);
  await savePrefs(user.id, prefs);
  return Response.json({ prefs, summary: describePrefs(prefs) });
}
