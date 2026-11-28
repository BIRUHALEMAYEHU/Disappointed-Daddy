import { seal, unseal } from "./crypto";
import { commitFromPin, type Pin } from "./pincheck";

/**
 * Which commit a web interview is reading. The server signs it and the browser hands it back each turn, so every
 * turn sees exactly the same code (and the prompt cache keeps working) even after a push or on another server.
 * It's signed so a browser can't point Dad at some other commit: GitHub serves commits from a whole fork network
 * through one repo's address, so an unchecked commit id could show code that isn't on this repo's branches.
 */
const PIN_HOURS = 12;

export function makePin(userId: number, repo: string, sha: string): string {
  return seal({ k: "pin", u: userId, r: repo.toLowerCase(), s: sha.toLowerCase() } satisfies Pin, PIN_HOURS * 3600);
}

/** The commit from a pin, or null if it's missing, expired, forged, or for another user or repo. */
export function readPin(pin: unknown, userId: number, repo: string): string | null {
  if (typeof pin !== "string" || pin.length > 600) return null;
  return commitFromPin(unseal<Pin>(pin), userId, repo);
}
