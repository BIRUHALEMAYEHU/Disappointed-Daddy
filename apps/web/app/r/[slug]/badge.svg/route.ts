import { loadCard } from "@/lib/cards";
import { badgeSvg } from "@/lib/reportcard";

export const runtime = "nodejs";

/** README badge: ![Disappointed Dad](https://.../r/<slug>/badge.svg) */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const found = await loadCard((await params).slug);
  return new Response(badgeSvg(found ? found.card.overall : "no card"), {
    status: found ? 200 : 404,
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=600, s-maxage=600",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
