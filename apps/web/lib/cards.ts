import { reportCardBySlug, type ReportCardRow } from "./db";
import type { CardData } from "./reportcard";

const SLUG = /^[A-Za-z0-9_-]{8,24}$/;

/** A published report card, or null for a bad or unknown link. */
export async function loadCard(slug: string): Promise<(ReportCardRow & { card: CardData }) | null> {
  if (!SLUG.test(slug)) return null;
  const row = await reportCardBySlug(slug);
  if (!row) return null;
  const card = row.data as CardData;
  if (!card || !Array.isArray(card.topics) || typeof card.overall !== "string") return null;
  return { ...row, card };
}
