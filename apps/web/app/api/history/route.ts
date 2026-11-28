import { currentUser, isSameOrigin } from "@/lib/auth";
import { clearSessions } from "@/lib/db";

export const runtime = "nodejs";

/** Clears the interview history list (grades per repo stay). */
export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  await clearSessions(user.id);
  return Response.json({ ok: true });
}
