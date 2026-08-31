// Top 50 countries for the phone-number country selector (personal-details-
// form.tsx's PhoneInput) — a blend of population and global business/tech
// relevance (every G7 economy, most of the EU, the major APAC/LatAm/MEA
// hubs), not a strict population ranking, plus Romania explicitly (this
// app's own home market). Sorted alphabetically by name, matching the
// standard professional-website pattern (type-ahead in the select jumps by
// first letter) rather than a population-ranked list that's harder to
// scan for a specific country.
export type PhoneCountry = {
  code: string; // ISO 3166-1 alpha-2
  name: string;
  dialCode: string; // E.164 country calling code, "+" prefixed
};

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: "AE", name: "United Arab Emirates", dialCode: "+971" },
  { code: "AR", name: "Argentina", dialCode: "+54" },
  { code: "AT", name: "Austria", dialCode: "+43" },
  { code: "AU", name: "Australia", dialCode: "+61" },
  { code: "BD", name: "Bangladesh", dialCode: "+880" },
  { code: "BE", name: "Belgium", dialCode: "+32" },
  { code: "BR", name: "Brazil", dialCode: "+55" },
  { code: "CA", name: "Canada", dialCode: "+1" },
  { code: "CH", name: "Switzerland", dialCode: "+41" },
  { code: "CL", name: "Chile", dialCode: "+56" },
  { code: "CN", name: "China", dialCode: "+86" },
  { code: "CO", name: "Colombia", dialCode: "+57" },
  { code: "CZ", name: "Czechia", dialCode: "+420" },
  { code: "DE", name: "Germany", dialCode: "+49" },
  { code: "DK", name: "Denmark", dialCode: "+45" },
  { code: "EG", name: "Egypt", dialCode: "+20" },
  { code: "ES", name: "Spain", dialCode: "+34" },
  { code: "FI", name: "Finland", dialCode: "+358" },
  { code: "FR", name: "France", dialCode: "+33" },
  { code: "GB", name: "United Kingdom", dialCode: "+44" },
  { code: "GR", name: "Greece", dialCode: "+30" },
  { code: "HK", name: "Hong Kong", dialCode: "+852" },
  { code: "HU", name: "Hungary", dialCode: "+36" },
  { code: "ID", name: "Indonesia", dialCode: "+62" },
  { code: "IE", name: "Ireland", dialCode: "+353" },
  { code: "IN", name: "India", dialCode: "+91" },
  { code: "IT", name: "Italy", dialCode: "+39" },
  { code: "JP", name: "Japan", dialCode: "+81" },
  { code: "KR", name: "South Korea", dialCode: "+82" },
  { code: "MX", name: "Mexico", dialCode: "+52" },
  { code: "MY", name: "Malaysia", dialCode: "+60" },
  { code: "NG", name: "Nigeria", dialCode: "+234" },
  { code: "NL", name: "Netherlands", dialCode: "+31" },
  { code: "NO", name: "Norway", dialCode: "+47" },
  { code: "PE", name: "Peru", dialCode: "+51" },
  { code: "PH", name: "Philippines", dialCode: "+63" },
  { code: "PK", name: "Pakistan", dialCode: "+92" },
  { code: "PL", name: "Poland", dialCode: "+48" },
  { code: "PT", name: "Portugal", dialCode: "+351" },
  { code: "RO", name: "Romania", dialCode: "+40" },
  { code: "RU", name: "Russia", dialCode: "+7" },
  { code: "SA", name: "Saudi Arabia", dialCode: "+966" },
  { code: "SE", name: "Sweden", dialCode: "+46" },
  { code: "SG", name: "Singapore", dialCode: "+65" },
  { code: "TH", name: "Thailand", dialCode: "+66" },
  { code: "TR", name: "Turkey", dialCode: "+90" },
  { code: "UA", name: "Ukraine", dialCode: "+380" },
  { code: "US", name: "United States", dialCode: "+1" },
  { code: "VN", name: "Vietnam", dialCode: "+84" },
  { code: "ZA", name: "South Africa", dialCode: "+27" },
];

const PHONE_COUNTRY_BY_CODE = new Map(PHONE_COUNTRIES.map((c) => [c.code, c]));

export function getPhoneCountry(code: string): PhoneCountry | undefined {
  return PHONE_COUNTRY_BY_CODE.get(code);
}

// Regional indicator symbols: each ASCII letter A-Z maps to U+1F1E6-U+1F1FF
// by offset, so a flag emoji is just its two-letter ISO code re-encoded —
// no emoji data to store or keep in sync with the country list above.
export function getFlagEmoji(code: string): string {
  return String.fromCodePoint(
    ...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}
