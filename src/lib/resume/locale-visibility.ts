import type { TargetLocale } from "@/lib/validations/resume";

// Defaults visibility of culturally-sensitive fields (date of birth,
// marital status, photo) by target locale — visible where norm-compliant
// (DACH, France), hidden where their presence creates real bias/legal
// risk (US/UK/CA). Always a suggested default, never a rule — every
// field stays independently overridable. Unlisted locales fall through
// to hidden, since a wrong "hidden" default costs nothing while a wrong
// "visible" default is real harm.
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
