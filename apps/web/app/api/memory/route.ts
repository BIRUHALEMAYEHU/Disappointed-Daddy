import { emptyMemory, forgetHabit, MAX_HABIT_CHARS, MAX_HABITS, rememberHabit } from "@disappointed-dad/core";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { DbMemoryStore } from "@/lib/interview";

export const runtime = "nodejs";

async function authed(req: Request) {
  if (!isSameOrigin(req)) return { error: Response.json({ error: "Forbidden" }, { status: 403 }) };
  const user = await currentUser();
  if (!user) return { error: Response.json({ error: "Sign in first." }, { status: 401 }) };
  return { user };
}

const kindOf = (v: unknown) => (v === "strength" ? "strength" : v === "weakness" ? "weakness" : null);

/**
 * Lets the user write Dad's memory themselves:
 *   { action: "add", text, kind }            add a habit
 *   { action: "edit", old, text, kind }      reword or reclassify one
 */
export async function PUT(req: Request) {
  const a = await authed(req);
  if (a.error) return a.error;
  const body = (await req.json().catch(() => null)) as { action?: unknown; text?: unknown; old?: unknown; kind?: unknown } | null;
  const kind = kindOf(body?.kind);
  const text = typeof body?.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  if (!kind || text.length < 8 || text.length > MAX_HABIT_CHARS) {
    return Response.json({ error: `Write between 8 and ${MAX_HABIT_CHARS} characters.` }, { status: 400 });
  }
  const store = new DbMemoryStore(a.user.id);
  const memory = await store.load();
  if (body?.action === "edit") {
    const h = memory.habits.find((x) => x.text === body.old);
    if (!h) return Response.json({ error: "That memory no longer exists." }, { status: 404 });
    h.text = text;
    h.kind = kind;
  } else if (body?.action === "add") {
    if (memory.habits.length >= MAX_HABITS) return Response.json({ error: `Dad remembers at most ${MAX_HABITS} things. Forget one first.` }, { status: 400 });
    rememberHabit(memory, text, kind, "added by you");
  } else {
    return Response.json({ error: "Invalid action." }, { status: 400 });
  }
  await store.save(memory);
  return Response.json({ habits: memory.habits });
}

/** Forgets one habit ({ text }) or all of them ({ all: true }). */
export async function DELETE(req: Request) {
  const a = await authed(req);
  if (a.error) return a.error;
  const body = (await req.json().catch(() => null)) as { text?: unknown; all?: unknown } | null;
  const store = new DbMemoryStore(a.user.id);
  if (body?.all === true) {
    await store.save(emptyMemory());
    return Response.json({ ok: true });
  }
  if (typeof body?.text !== "string") return Response.json({ error: "Which memory?" }, { status: 400 });
  const memory = await store.load();
  if (forgetHabit(memory, body.text)) await store.save(memory);
  return Response.json({ ok: true });
}
