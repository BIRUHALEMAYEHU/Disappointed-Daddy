import { PROMPT_VERSION } from "@disappointed-dad/core";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { feedbackToday, saveFeedback } from "@/lib/db";
import { parseFeedback } from "@/lib/feedback";

export const runtime = "nodejs";

const DAILY_LIMIT = 300;

/** "Was that a good question?" and "How real did this interview feel?" ratings. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const parsed = parseFeedback(await req.json().catch(() => null));
  if (typeof parsed === "string") return Response.json({ error: parsed }, { status: 400 });
  if ((await feedbackToday(user.id)) >= DAILY_LIMIT) return Response.json({ error: "That's a lot of feedback for one day. Thank you." }, { status: 429 });
  await saveFeedback({ ...parsed, userId: user.id, promptVersion: PROMPT_VERSION });
  return Response.json({ ok: true });
}
