import { currentUser } from "@/lib/auth";
import { exportUserData } from "@/lib/db";

export const runtime = "nodejs";

/** Downloads everything Dad knows about the signed-in user as one JSON file. */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const data = { exportedAt: new Date().toISOString(), ...(await exportUserData(user.id)) };
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="disappointed-dad-${user.login}.json"`,
      "cache-control": "no-store",
    },
  });
}
