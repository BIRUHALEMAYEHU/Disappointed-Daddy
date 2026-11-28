import postgres from "postgres";
import { env } from "./env";

type Sql = ReturnType<typeof postgres>;
const g = globalThis as unknown as { __sql?: Sql };

/** One shared connection pool (reused across hot reloads in dev). */
export function db(): Sql {
  // prepare: false is required for Supabase's transaction pooler.
  g.__sql ??= postgres(env("DATABASE_URL"), { prepare: false, max: 5 });
  return g.__sql;
}

export type Plan = "none" | "pro";

export interface User {
  id: number;
  login: string;
  /** GitHub's numeric account ID, as a string (never changes, unlike the login). */
  githubId: string;
  /** Manual permanent override: "pro" may use the hosted model. Use lib/plans.ts isPro() to decide access. */
  plan: Plan;
  /** Legacy time-based Pro (no longer granted; kept so older grants still count). */
  proUntil: Date | null;
  /** Prepaid AI credit in micro-dollars (1 USD = 1,000,000). Hosted usage is charged against it. */
  creditMicroUsd: number;
  /** When the GitHub account was created (free-tier abuse check). */
  githubCreatedAt: Date | null;
  /** When the user confirmed 18+ and accepted the free tier's data terms. */
  freeTermsAcceptedAt: Date | null;
}

export async function upsertGithubUser(githubId: number, login: string, githubCreatedAt: Date | null = null): Promise<User> {
  const [user] = await db()<User[]>`
    insert into users (github_id, login, github_created_at) values (${githubId}, ${login}, ${githubCreatedAt})
    on conflict (github_id) do update
      set login = excluded.login,
          github_created_at = coalesce(excluded.github_created_at, users.github_created_at)
    returning id::int as id, login, github_id::text as "githubId", plan, pro_until as "proUntil",
      credit_micro_usd::float8 as "creditMicroUsd", github_created_at as "githubCreatedAt",
      free_terms_accepted_at as "freeTermsAcceptedAt"`;
  return user;
}

export async function userById(id: number): Promise<User | null> {
  const [user] = await db()<User[]>`
    select id::int as id, login, github_id::text as "githubId", plan, pro_until as "proUntil",
      credit_micro_usd::float8 as "creditMicroUsd", github_created_at as "githubCreatedAt",
      free_terms_accepted_at as "freeTermsAcceptedAt"
    from users where id = ${id}`;
  return user ?? null;
}

export async function setGithubCreatedAt(userId: number, createdAt: Date): Promise<void> {
  await db()`update users set github_created_at = ${createdAt} where id = ${userId}`;
}

export async function acceptFreeTerms(userId: number): Promise<void> {
  await db()`update users set free_terms_accepted_at = now() where id = ${userId} and free_terms_accepted_at is null`;
}

export async function freeUsageToday(userId: number): Promise<{ interviews: number; turns: number }> {
  const [row] = await db()<{ interviews: number; turns: number }[]>`
    select free_interviews as interviews, free_turns as turns from usage_daily
    where user_id = ${userId} and day = (now() at time zone 'utc')::date`;
  return row ?? { interviews: 0, turns: 0 };
}

/** Counts one free turn (and one free interview when starting), atomically. Returns today's new totals. */
export async function recordFreeUse(userId: number, starting: boolean): Promise<{ interviews: number; turns: number }> {
  const add = starting ? 1 : 0;
  const [row] = await db()<{ interviews: number; turns: number }[]>`
    insert into usage_daily (user_id, day, requests, free_interviews, free_turns)
    values (${userId}, (now() at time zone 'utc')::date, 0, ${add}, 1)
    on conflict (user_id, day) do update
      set free_interviews = usage_daily.free_interviews + ${add},
          free_turns = usage_daily.free_turns + 1
    returning free_interviews as interviews, free_turns as turns`;
  return row;
}

/** Atomically adds one request to today's count and returns the new total. */
export async function incrementUsage(userId: number): Promise<number> {
  const [row] = await db()<{ requests: number }[]>`
    insert into usage_daily (user_id, day, requests) values (${userId}, (now() at time zone 'utc')::date, 1)
    on conflict (user_id, day) do update set requests = usage_daily.requests + 1
    returning requests`;
  return row.requests;
}

export async function loadWebProgress(userId: number, repo: string): Promise<unknown | null> {
  const [row] = await db()<{ data: unknown }[]>`select data from web_progress where user_id = ${userId} and repo = ${repo}`;
  return row?.data ?? null;
}

/** Returns true if this was the first save for this repo. */
export async function saveWebProgress(userId: number, repo: string, data: unknown): Promise<boolean> {
  const [row] = await db()<{ inserted: boolean }[]>`
    insert into web_progress (user_id, repo, data) values (${userId}, ${repo}, ${db().json(data as never)})
    on conflict (user_id, repo) do update set data = excluded.data, updated_at = now()
    returning (xmax = 0) as inserted`;
  return row.inserted;
}

/** Payment verification attempts in the last hour and day (for rate limiting). */
export async function recentPaymentAttempts(userId: number): Promise<{ hour: number; day: number }> {
  const [row] = await db()<{ hour: number; day: number }[]>`
    select count(*) filter (where created_at > now() - interval '1 hour')::int as hour,
           count(*)::int as day
    from payment_attempts where user_id = ${userId} and created_at > now() - interval '1 day'`;
  return row;
}

export async function recordPaymentAttempt(userId: number): Promise<void> {
  await db()`insert into payment_attempts (user_id) values (${userId})`;
}

export async function birrReferenceUsed(bank: string, reference: string): Promise<boolean> {
  const rows = await db()`select 1 from birr_payments where bank = ${bank} and reference = ${reference}`;
  return rows.length > 0;
}

/**
 * Records a verified Birr payment and adds its credit, atomically. Returns the new balance (micro-dollars),
 * or null if the reference was already used (the unique constraint makes double-spending impossible,
 * even when two requests race).
 */
export async function grantBirrPayment(p: {
  userId: number;
  bank: string;
  reference: string;
  amount: number;
  creditMicroUsd: number;
  payerName: string | null;
  receiverAccount: string | null;
  paidAt: Date | null;
}): Promise<number | null> {
  return db().begin(async (sql) => {
    const inserted = await sql`
      insert into birr_payments (user_id, bank, reference, amount, payer_name, receiver_account, paid_at, credit_micro_usd)
      values (${p.userId}, ${p.bank}, ${p.reference}, ${p.amount}, ${p.payerName}, ${p.receiverAccount}, ${p.paidAt}, ${p.creditMicroUsd})
      on conflict (bank, reference) do nothing
      returning id`;
    if (inserted.length === 0) return null;
    const [user] = await sql<{ balance: number }[]>`
      update users set credit_micro_usd = credit_micro_usd + ${p.creditMicroUsd}
      where id = ${p.userId}
      returning credit_micro_usd::float8 as balance`;
    await sql`
      insert into credit_ledger (user_id, delta_micro_usd, balance_after, kind, detail)
      values (${p.userId}, ${p.creditMicroUsd}, ${user.balance}, 'topup', ${`birr:${p.bank}:${p.reference}`})`;
    return user.balance;
  });
}

/**
 * Charges real AI cost against a user's credit and logs it. The balance may dip slightly below zero
 * on the last request (we can't know a response's size in advance); the next request is then refused.
 * Returns the new balance.
 */
export async function chargeUsage(p: {
  userId: number;
  costMicroUsd: number;
  model: string;
  inputTokens: number;
  outputTokens: number;
}): Promise<number> {
  if (p.costMicroUsd <= 0) return (await userById(p.userId))?.creditMicroUsd ?? 0;
  // One statement (so one round trip) that is still atomic: the debit and its ledger row happen together or not at all.
  const [row] = await db()<{ balance: number }[]>`
    with debit as (
      update users set credit_micro_usd = credit_micro_usd - ${p.costMicroUsd}
      where id = ${p.userId}
      returning credit_micro_usd
    )
    insert into credit_ledger (user_id, delta_micro_usd, balance_after, kind, detail, input_tokens, output_tokens)
    select ${p.userId}, ${-p.costMicroUsd}, debit.credit_micro_usd, 'usage', ${p.model}, ${p.inputTokens}, ${p.outputTokens}
    from debit
    returning balance_after::float8 as balance`;
  // No row means the user no longer exists (deleted mid-request): nothing to charge.
  return row?.balance ?? 0;
}

export async function usageToday(userId: number): Promise<number> {
  const [row] = await db()<{ requests: number }[]>`
    select requests from usage_daily where user_id = ${userId} and day = (now() at time zone 'utc')::date`;
  return row?.requests ?? 0;
}

// ---------- dashboard and session history ----------

export type VerdictStatus = "solid" | "partial" | "weak";
export interface SessionVerdict {
  topic: string;
  status: VerdictStatus;
  notes: string;
}
export interface SessionRow {
  id: string;
  repo: string;
  mode: string;
  hard: boolean;
  tier: string;
  turns: number;
  verdicts: SessionVerdict[];
  mockScore: number | null;
  startedAt: Date;
  updatedAt: Date;
}
export interface SessionKey {
  id: string;
  userId: number;
  repo: string;
  mode: string;
  hard: boolean;
  tier: string;
}

/**
 * Records one event of a web interview. Creates the row on first use. The `where` makes sure a
 * session id can only ever be updated by the user who created it.
 */
export async function saveSessionEvent(k: SessionKey, e: { turn?: boolean; verdict?: SessionVerdict; mockScore?: number }) {
  const verdicts = e.verdict
    ? [{ topic: e.verdict.topic.slice(0, 120), status: e.verdict.status, notes: e.verdict.notes.slice(0, 400) }]
    : [];
  await db()`
    insert into web_sessions (id, user_id, repo, mode, hard, tier, turns, verdicts, mock_score)
    values (${k.id}, ${k.userId}, ${k.repo}, ${k.mode}, ${k.hard}, ${k.tier}, ${e.turn ? 1 : 0},
      ${db().json(verdicts)}, ${e.mockScore ?? null})
    on conflict (id) do update set
      turns = web_sessions.turns + excluded.turns,
      verdicts = case when jsonb_array_length(web_sessions.verdicts) < 100
        then web_sessions.verdicts || excluded.verdicts else web_sessions.verdicts end,
      mock_score = coalesce(excluded.mock_score, web_sessions.mock_score),
      updated_at = now()
    where web_sessions.user_id = excluded.user_id`;
}

export async function recentSessions(userId: number, limit = 30): Promise<SessionRow[]> {
  return db()<SessionRow[]>`
    select id::text, repo, mode, hard, tier, turns, verdicts, mock_score as "mockScore",
      started_at as "startedAt", updated_at as "updatedAt"
    from web_sessions where user_id = ${userId} and (turns > 0 or jsonb_array_length(verdicts) > 0)
    order by updated_at desc limit ${limit}`;
}

export async function sessionCount(userId: number): Promise<number> {
  const [row] = await db()<{ n: number }[]>`
    select count(*)::int as n from web_sessions where user_id = ${userId} and turns > 0`;
  return row.n;
}

export async function allWebProgress(userId: number): Promise<{ repo: string; data: unknown; updatedAt: Date }[]> {
  return db()<{ repo: string; data: unknown; updatedAt: Date }[]>`
    select repo, data, updated_at as "updatedAt" from web_progress where user_id = ${userId}
    order by updated_at desc limit 100`;
}

// ---------- report cards ----------

export interface ReportCardRow {
  slug: string;
  userId: number;
  login: string;
  repo: string;
  data: unknown;
  createdAt: Date;
  updatedAt: Date;
}

/** Creates or refreshes a user's card for a repo. The slug stays the same on refresh, so badges keep working. */
export async function upsertReportCard(p: { slug: string; userId: number; login: string; repo: string; data: unknown }): Promise<string> {
  const [row] = await db()<{ slug: string }[]>`
    insert into report_cards (slug, user_id, login, repo, data)
    values (${p.slug}, ${p.userId}, ${p.login}, ${p.repo}, ${db().json(p.data as never)})
    on conflict (user_id, repo) do update set data = excluded.data, login = excluded.login, updated_at = now()
    returning slug`;
  return row.slug;
}

export async function reportCardBySlug(slug: string): Promise<ReportCardRow | null> {
  const [row] = await db()<ReportCardRow[]>`
    select slug, user_id::int as "userId", login, repo, data, created_at as "createdAt", updated_at as "updatedAt"
    from report_cards where slug = ${slug}`;
  return row ?? null;
}

export async function reportCardsFor(userId: number): Promise<{ repo: string; slug: string }[]> {
  return db()<{ repo: string; slug: string }[]>`select repo, slug from report_cards where user_id = ${userId}`;
}

export async function deleteReportCard(userId: number, repo: string): Promise<void> {
  await db()`delete from report_cards where user_id = ${userId} and repo = ${repo}`;
}

// ---------- cross-project memory ----------

export async function loadMemory(userId: number): Promise<unknown | null> {
  const [row] = await db()<{ memory: unknown }[]>`select memory from users where id = ${userId}`;
  return row?.memory ?? null;
}

export async function saveMemory(userId: number, memory: unknown): Promise<void> {
  await db()`update users set memory = ${db().json(memory as never)} where id = ${userId}`;
}

// ---------- feedback ----------

export interface FeedbackInput {
  userId: number;
  sessionId: string;
  kind: "question" | "session";
  rating: number;
  turn: number;
  mode: string | null;
  tier: string | null;
  promptVersion: number;
  comment: string | null;
}

/** Saves a rating; rating the same thing again replaces the earlier rating. */
export async function saveFeedback(f: FeedbackInput): Promise<void> {
  await db()`
    insert into feedback (user_id, session_id, kind, rating, turn, mode, tier, prompt_version, comment)
    values (${f.userId}, ${f.sessionId}, ${f.kind}, ${f.rating}, ${f.turn}, ${f.mode}, ${f.tier}, ${f.promptVersion}, ${f.comment})
    on conflict (user_id, session_id, kind, turn) do update
      set rating = excluded.rating, comment = coalesce(excluded.comment, feedback.comment), created_at = now()`;
}

export async function feedbackToday(userId: number): Promise<number> {
  const [row] = await db()<{ n: number }[]>`
    select count(*)::int as n from feedback where user_id = ${userId} and created_at > now() - interval '1 day'`;
  return row.n;
}

// ---------- personal settings and "what Dad knows" ----------

export async function loadPrefs(userId: number): Promise<unknown | null> {
  const [row] = await db()<{ prefs: unknown }[]>`select dad_prefs as prefs from users where id = ${userId}`;
  return row?.prefs ?? null;
}

export async function savePrefs(userId: number, prefs: unknown): Promise<void> {
  await db()`update users set dad_prefs = ${db().json(prefs as never)} where id = ${userId}`;
}

export async function deleteRepoProgress(userId: number, repo: string): Promise<void> {
  await db()`delete from web_progress where user_id = ${userId} and repo = ${repo}`;
}

/** Removes one topic's grade from a repo. */
export async function deleteTopic(userId: number, repo: string, topic: string): Promise<void> {
  await db()`
    update web_progress set data = jsonb_set(data, '{topics}', coalesce(data->'topics', '{}'::jsonb) - ${topic}), updated_at = now()
    where user_id = ${userId} and repo = ${repo}`;
}

export async function clearSessions(userId: number): Promise<void> {
  await db()`delete from web_sessions where user_id = ${userId}`;
}

/** Everything Dad knows about a user, for the "download my data" button. */
export async function exportUserData(userId: number) {
  const sql = db();
  const [account] = await sql`
    select login, created_at as "createdAt", memory, dad_prefs as "prefs", free_terms_accepted_at as "freeTermsAcceptedAt"
    from users where id = ${userId}`;
  const [progress, sessions, cards, feedback] = await Promise.all([
    sql`select repo, data, updated_at as "updatedAt" from web_progress where user_id = ${userId} order by repo`,
    sql`select id, repo, mode, hard, tier, turns, verdicts, mock_score as "mockScore", started_at as "startedAt"
        from web_sessions where user_id = ${userId} order by started_at desc`,
    sql`select slug, repo, data, updated_at as "updatedAt" from report_cards where user_id = ${userId}`,
    sql`select session_id as "sessionId", kind, rating, turn, mode, tier, prompt_version as "promptVersion", comment, created_at as "createdAt"
        from feedback where user_id = ${userId} order by created_at desc`,
  ]);
  return { account, progress, sessions, reportCards: cards, feedback };
}

/**
 * Wipes everything Dad has learned about a user: grades, history, memory, settings, report cards and ratings.
 * Keeps the account itself, its credit and payment records.
 */
export async function forgetEverything(userId: number): Promise<void> {
  await db().begin(async (sql) => {
    await sql`delete from web_progress where user_id = ${userId}`;
    await sql`delete from web_sessions where user_id = ${userId}`;
    await sql`delete from report_cards where user_id = ${userId}`;
    await sql`delete from feedback where user_id = ${userId}`;
    await sql`update users set memory = null, dad_prefs = null where id = ${userId}`;
  });
}

// ---------- admin ----------

export async function adminStats() {
  const sql = db();
  const [[users], [interviews], tiers, [money], realism, questions, comments, errors, [errorCount]] = await Promise.all([
    sql`select count(*)::int as total,
          count(*) filter (where created_at > now() - interval '7 days')::int as "new7d",
          count(*) filter (where created_at > now() - interval '1 day')::int as "new1d"
        from users`,
    sql`select count(*)::int as total,
          count(*) filter (where started_at > now() - interval '1 day')::int as "today",
          count(*) filter (where started_at > now() - interval '7 days')::int as "week",
          count(distinct user_id) filter (where started_at > now() - interval '7 days')::int as "activeUsers7d"
        from web_sessions where turns > 0`,
    sql`select split_part(tier, ':', 1) as tier, count(*)::int as n
        from web_sessions where turns > 0 and started_at > now() - interval '7 days' group by 1 order by 2 desc`,
    sql`select coalesce(sum(amount), 0)::float8 as "birrTotal", count(*)::int as payments,
          coalesce(sum(amount) filter (where verified_at > now() - interval '30 days'), 0)::float8 as "birr30d"
        from birr_payments`,
    sql`select prompt_version as "promptVersion", round(avg(rating)::numeric, 2)::float8 as avg, count(*)::int as n
        from feedback where kind = 'session' group by 1 order by 1 desc`,
    sql`select prompt_version as "promptVersion", count(*) filter (where rating = 1)::int as good,
          count(*) filter (where rating = -1)::int as bad
        from feedback where kind = 'question' group by 1 order by 1 desc`,
    sql`select f.rating, f.mode, f.tier, f.comment, f.created_at as "createdAt", u.login
        from feedback f join users u on u.id = f.user_id
        where f.kind = 'session' and f.comment is not null order by f.created_at desc limit 20`,
    sql`select e.source, e.route, e.message, e.digest, e.created_at as "createdAt", u.login
        from error_events e left join users u on u.id = e.user_id order by e.created_at desc limit 40`,
    sql`select count(*) filter (where created_at > now() - interval '1 day')::int as "day",
          count(*) filter (where created_at > now() - interval '7 days')::int as "week" from error_events`,
  ]);
  return { users, interviews, tiers, money, realism, questions, comments, errors, errorCount };
}

/**
 * Counts one proxied model call for the daily limits. Only calls that answer a new user message count as a turn
 * (tool steps inside a turn don't), matching how the web counts; every call counts toward a separate, larger cap.
 */
export async function incrementProxyUsage(userId: number, isTurn: boolean): Promise<{ turns: number; calls: number }> {
  const t = isTurn ? 1 : 0;
  const [row] = await db()<{ turns: number; calls: number }[]>`
    insert into usage_daily (user_id, day, requests, calls) values (${userId}, (now() at time zone 'utc')::date, ${t}, 1)
    on conflict (user_id, day) do update set requests = usage_daily.requests + ${t}, calls = usage_daily.calls + 1
    returning requests as turns, calls`;
  return row;
}
