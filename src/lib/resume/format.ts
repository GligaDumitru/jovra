import type { Locale } from "@/i18n/locales";
import type { DateFormat } from "@/lib/validations/resume";

import type { DocumentText } from "./document-text";

// Text helpers for the resume document: the preview (and so the PDF, which
// renders the same tree) and the DOCX share them (spec 0013, AC-7).

// "iso" is a no-op formatter: returns the value unchanged, matching how
// resumes already rendered before this setting existed. Month names come
// from Intl in the document's language; UTC so the month never shifts.
export function formatMonthYear(value: string, format: DateFormat, language: Locale): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) {
    return value;
  }
  const [, year, month] = match;
  if (format === "numeric-slash") {
    return `${month}/${year}`;
  }
  if (format === "short-month-year") {
    const index = Number(month) - 1;
    if (index < 0 || index > 11) {
      return value;
    }
    const monthName = new Intl.DateTimeFormat(language, { month: "short", timeZone: "UTC" }).format(
      Date.UTC(Number(year), index, 1),
    );
    return `${monthName} ${year}`;
  }
  return value;
}

// Fallback avatar content until a real photo exists, so the slot looks
// intentional rather than empty.
export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "";
  }
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

// "start – end", "start – Present", with "?" for a missing end. `present`
// is the caller's word for it: the document's language in the resume, the
// UI language in the builder's collapsed rows (spec 0013).
export function rangeText(start: string, end: string, current: boolean, present: string) {
  if (!start && !end && !current) {
    return "";
  }
  return `${start || "?"} – ${current ? present : end || "?"}`;
}

export function dateRange(
  start: string,
  end: string,
  current: boolean,
  format: DateFormat,
  { language, messages }: DocumentText,
) {
  return rangeText(
    start && formatMonthYear(start, format, language),
    end && formatMonthYear(end, format, language),
    current,
    messages.present,
  );
}
