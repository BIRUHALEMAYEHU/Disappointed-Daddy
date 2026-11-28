/** Details shown on the privacy policy and terms. Set them in the environment, not in code. */

export const LEGAL_UPDATED = "2026-11-28";

/** Who runs the service, e.g. "Jane Doe, Addis Ababa, Ethiopia". */
export const operatorName = () => process.env.LEGAL_OPERATOR?.trim() || "the independent developer who runs Disappointed Dad, based in Ethiopia";

/** Where people can reach us about privacy, refunds or account deletion. */
export const contactEmail = () => process.env.CONTACT_EMAIL?.trim() || null;
