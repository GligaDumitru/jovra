import "server-only";
import { createHash, randomBytes } from "node:crypto";

// The raw token goes in the emailed link; only its hash is ever persisted,
// so a leaked database dump can't be used to forge activation/reset links.
export function generateToken() {
  const raw = randomBytes(32).toString("hex");
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}
