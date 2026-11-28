import { currentUser, isSameOrigin } from "@/lib/auth";
import { logError } from "@/lib/errorlog";

export const runtime = "nodejs";

/** Browser crash reports from the error page. Only the message, the page path and Next.js's digest. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new Response(null, { status: 403 });
  const raw = await req.text();
  if (raw.length > 4000) return new Response(null, { status: 413 });
  let body: { message?: unknown; digest?: unknown; path?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const path = typeof body.path === "string" && body.path.startsWith("/") ? body.path.split("?")[0] : "(unknown page)";
  const user = await currentUser().catch(() => null);
  await logError({
    source: "client",
    route: path,
    message: typeof body.message === "string" ? body.message : "(no message)",
    digest: typeof body.digest === "string" ? body.digest : null,
    userId: user?.id ?? null,
  });
  return new Response(null, { status: 204 });
}
