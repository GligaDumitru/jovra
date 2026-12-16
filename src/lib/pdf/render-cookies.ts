import { LOCALE_COOKIE } from "@/i18n/request";
import { ANON_DRAFT_COOKIE } from "@/lib/resume/anon-cookie";

// The headless browser gets only the cookies the print page reads (spec
// 0006, AC-6): the Auth.js session (plain on http, `__Secure-` on https,
// and its chunks `.0` to `.9` when the token is large), the anon draft
// cookie and the locale. Anything else the user's browser holds (analytics,
// other apps on this host, future cookies) never reaches Chromium.
const SESSION_COOKIE = /^(?:__Secure-)?authjs\.session-token(?:\.\d)?$/;

function isRenderCookie(name: string) {
  return SESSION_COOKIE.test(name) || name === ANON_DRAFT_COOKIE || name === LOCALE_COOKIE;
}

export function renderCookieHeader(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) {
    return null;
  }
  const kept = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter((part) => {
      // Only the first `=` separates name and value; values may hold more.
      const equals = part.indexOf("=");
      return equals > 0 && isRenderCookie(part.slice(0, equals));
    });
  return kept.length > 0 ? kept.join("; ") : null;
}
