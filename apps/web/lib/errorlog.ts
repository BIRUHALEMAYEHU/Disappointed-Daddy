import { db } from "./db";
import { scrubMessage } from "./scrub";

/** At most this many errors are kept per day, so a crash loop or spam can't fill the database. */
const DAILY_CAP = 2000;

/** Records an error for the admin page. Never throws and never blocks the caller for long. */
export async function logError(e: { source: "server" | "client"; route: string; message: string; digest?: string | null; userId?: number | null }) {
  try {
    await db()`
      insert into error_events (source, route, message, digest, user_id)
      select ${e.source}, ${e.route.slice(0, 120)}, ${scrubMessage(e.message) || "(no message)"}, ${e.digest?.slice(0, 64) ?? null}, ${e.userId ?? null}
      where (select count(*) from error_events where created_at > now() - interval '1 day') < ${DAILY_CAP}`;
  } catch {
    /* the error log must never cause errors of its own */
  }
}
