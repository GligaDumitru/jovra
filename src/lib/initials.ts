// Avatar fallback text, shared by the account menu (AccountNav) and the
// résumé preview's photo slot. Both used to carry their own copy of this
// logic — byte-identical in the name-handling half, which is exactly the
// kind of duplication that drifts the moment one side fixes an edge case.
//
// Two exports rather than one with an optional argument: the résumé
// document has no email to fall back to (it renders whatever name the user
// typed, and an empty slot is correct when they typed nothing), while the
// account menu always has a signed-in address to lean on. Collapsing them
// would mean passing "" as an email that is never used.

// First grapheme of a string, not its first UTF-16 code unit. `str[0]` on a
// name starting outside the BMP returns half a surrogate pair and renders
// as a replacement character — `Array.from` iterates code points, so an
// astral first letter survives.
function firstLetter(part: string): string {
  return Array.from(part)[0] ?? "";
}

/**
 * Initials from a person's name: first and last initial, or just the first
 * when there's only one word. Returns "" for an empty or whitespace-only
 * name, so callers can treat a falsy result as "nothing to show".
 */
export function initialsFromName(fullName: string | null | undefined): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "";
  }
  const first = firstLetter(parts[0]);
  const last = parts.length > 1 ? firstLetter(parts[parts.length - 1]) : "";
  return (first + last).toUpperCase();
}

/**
 * Initials for a signed-in user, falling back to the email when no usable
 * name exists. Never returns "" for a non-empty email, so the avatar always
 * has something to render.
 *
 * The fallback reads the local part rather than the raw address, so a short
 * address degrades to a letter instead of punctuation ("a@b.com" gives "A",
 * not "A@").
 */
export function initialsFromNameOrEmail(name: string | null | undefined, email: string): string {
  const fromName = initialsFromName(name);
  if (fromName) {
    return fromName;
  }
  const localPart = email.split("@")[0] ?? "";
  return Array.from(localPart).slice(0, 2).join("").toUpperCase();
}
