import type { TargetLocale } from "@/lib/validations/resume";

// PRD §5.4/§8.8: default the visibility of culturally-sensitive fields
// (date of birth, marital status, photo) by target locale, not globally —
// visible by default where norm-compliant (DACH, France), hidden by
// default where their presence creates real bias/legal risk for the
// candidate (US/UK/CA).
// Always a suggested default, never a rule — every field stays independently
// overridable in the form regardless of what this returns. Any locale not
// listed here (including "") falls through to the conservative default:
// hidden, since a wrong "hidden" default costs a candidate nothing, while a
// wrong "visible" default is the actual harm the PRD is protecting against.
const VISIBLE_BY_DEFAULT: Partial<Record<TargetLocale, boolean>> = {
  DE: true,
  AT: true,
  CH: true,
  FR: true,
};

export function getLocaleVisibilityDefaults(locale: TargetLocale | "") {
  const visible = locale ? (VISIBLE_BY_DEFAULT[locale] ?? false) : false;
  return { showDateOfBirth: visible, showMaritalStatus: visible, showPhoto: visible };
}
