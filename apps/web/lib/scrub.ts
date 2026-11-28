/** Pure helpers for the error log. */

/** Strips anything that looks like a secret or long blob before saving. */
export function scrubMessage(message: string): string {
  return message
    .replace(/\b(sk|dd|AIza|AQ|gsk|xai)[-_.A-Za-z0-9]{12,}/g, "[key]")
    .replace(/[A-Za-z0-9+/=_-]{40,}/g, "[blob]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}
