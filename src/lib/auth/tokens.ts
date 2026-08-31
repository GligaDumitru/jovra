import { createHash, randomBytes, randomInt } from "node:crypto";
import "server-only";

// The raw token goes in the emailed link; only its hash is ever persisted,
// so a leaked database dump can't be used to forge activation/reset links.
export function generateToken() {
  const raw = randomBytes(32).toString("hex");
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

// Same hash-only-persisted shape as generateToken() above, just a short
// numeric code (emailed, typed by hand) instead of a long hex value in a
// link — hashToken works on any string, so it's reused as-is.
export function generateLoginCode() {
  const raw = randomInt(0, 1_000_000).toString().padStart(6, "0");
  return { raw, hash: hashToken(raw) };
}
