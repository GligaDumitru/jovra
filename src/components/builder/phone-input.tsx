"use client";

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { getFlagEmoji, getPhoneCountry, PHONE_COUNTRIES } from "@/lib/resume/phone-countries";

// Country select (flag + name + dial code) + local number field, the same
// pattern most professional sites use for a phone field — composes both
// into personalDetails.phone's own single stored string (see
// validations/resume.ts's comment on why `phone` stays one flat value
// rather than every consumer needing to assemble it from parts).
export function PhoneInput({
  phone,
  phoneCountry,
  onChange,
  invalid,
  describedBy,
}: {
  phone: string;
  phoneCountry: string;
  onChange: (next: { phone: string; phoneCountry: string }) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const t = useUiText("Builder.phone");
  const country = getPhoneCountry(phoneCountry);
  // `phone` always carries its own dial-code prefix once a country's been
  // picked (composed below) — strip it back off so the number field only
  // ever shows the local part someone actually typed, not a duplicate of
  // what the dropdown already shows.
  const localNumber =
    country && phone.startsWith(country.dialCode)
      ? phone.slice(country.dialCode.length).trimStart()
      : phone;

  function selectCountry(code: string | null) {
    const next = code ? getPhoneCountry(code) : undefined;
    if (!next) {
      return;
    }
    onChange({ phone: `${next.dialCode} ${localNumber}`.trim(), phoneCountry: next.code });
  }

  function updateNumber(value: string) {
    onChange({ phone: country ? `${country.dialCode} ${value}`.trim() : value, phoneCountry });
  }

  return (
    <div className="flex gap-2">
      <Select value={phoneCountry} onValueChange={selectCountry}>
        <SelectTrigger className="w-[6.5rem] shrink-0" aria-label={t("countryCode")}>
          <SelectValue placeholder={t("code")}>
            {(value: string) => {
              const selected = getPhoneCountry(value);
              return selected ? `${getFlagEmoji(selected.code)} ${selected.dialCode}` : t("code");
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {PHONE_COUNTRIES.map((c) => (
            <SelectItem key={c.code} value={c.code}>
              {getFlagEmoji(c.code)} {c.name} ({c.dialCode})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        id="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={localNumber}
        onChange={(event) => updateNumber(event.target.value)}
        placeholder="712 345 678"
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="min-w-0 flex-1"
      />
    </div>
  );
}
