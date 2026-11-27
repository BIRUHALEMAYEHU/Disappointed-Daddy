import { emptyMemory, forgetHabit } from "@disappointed-dad/core";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { DbMemoryStore } from "@/lib/interview";

export const runtime = "nodejs";

/** Forgets one habit ({ text }) or everything ({ all: true }). */
export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { text?: unknown; all?: unknown } | null;
  const store = new DbMemoryStore(user.id);
  if (body?.all === true) {
    await store.save(emptyMemory());
    return Response.json({ ok: true });
  }
  if (typeof body?.text !== "string") return Response.json({ error: "Which memory?" }, { status: 400 });
  const memory = await store.load();
  if (forgetHabit(memory, body.text)) await store.save(memory);
  return Response.json({ ok: true });
}
