import { currentUser, isSameOrigin } from "@/lib/auth";
import { forgetEverything } from "@/lib/db";

export const runtime = "nodejs";

/** Makes Dad forget everything about the user. The account, credit and payments stay. */
export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== "forget") return Response.json({ error: "Confirmation missing." }, { status: 400 });
  await forgetEverything(user.id);
  return Response.json({ ok: true });
}
