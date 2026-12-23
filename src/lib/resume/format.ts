import type { DateFormat } from "@/lib/validations/resume";

// Text helpers for the resume preview (and so the PDF, which renders the
// same tree).

// "iso" is a no-op formatter — returns the value unchanged, matching how
// resumes already rendered before this setting existed.
export function formatMonthYear(value: string, format: DateFormat): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) {
    return value;
  }
  const [, year, month] = match;
  if (format === "numeric-slash") {
    return `${month}/${year}`;
  }
  if (format === "short-month-year") {
    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    const index = Number(month) - 1;
    return index >= 0 && index < 12 ? `${monthNames[index]} ${year}` : value;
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

export function dateRange(start: string, end: string, current: boolean, format: DateFormat) {
  if (!start && !end && !current) {
    return "";
  }
  const formattedStart = start ? formatMonthYear(start, format) : "?";
  const formattedEnd = current ? "Present" : end ? formatMonthYear(end, format) : "?";
  return `${formattedStart} – ${formattedEnd}`;
}
