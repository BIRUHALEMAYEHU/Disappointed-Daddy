/** Pure checks for commit pins (lib/pin.ts signs and verifies the signature). */

export interface Pin {
  k: "pin";
  u: number;
  r: string;
  s: string;
}

/** The commit in an already signature-checked pin, if it belongs to this user and repo. */
export function commitFromPin(p: Partial<Pin> | null, userId: number, repo: string): string | null {
  if (!p || p.k !== "pin" || p.u !== userId || p.r !== repo.toLowerCase()) return null;
  return typeof p.s === "string" && /^[0-9a-f]{40}$/.test(p.s) ? p.s : null;
}
