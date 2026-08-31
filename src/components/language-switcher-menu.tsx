"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { setLocaleAction } from "@/app/actions/locale";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LOCALE_FLAGS, LOCALE_LABELS, SUPPORTED_LOCALES, type Locale } from "@/i18n/locales";

// router.refresh() (not the doc recipe's redirect('/')) after the cookie
// write — this can be triggered from anywhere in the app (builder, auth,
// dashboard), so a hard redirect to "/" would lose whatever the user was
// doing. refresh() re-runs the current route's Server Components against
// the new locale cookie in place.
export function LanguageSwitcherMenu({
  currentLocale,
  ariaLabel,
}: {
  currentLocale: string;
  ariaLabel: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function selectLocale(next: string | null) {
    if (!next || next === currentLocale) {
      return;
    }
    startTransition(async () => {
      await setLocaleAction(next);
      router.refresh();
    });
  }

  return (
    <Select value={currentLocale} onValueChange={selectLocale} disabled={isPending}>
      <SelectTrigger
        className="w-auto shrink-0 gap-1 border-none px-2 shadow-none"
        aria-label={ariaLabel}
      >
        <SelectValue>
          {(value: string) => LOCALE_FLAGS[value as Locale] ?? LOCALE_FLAGS.en}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {SUPPORTED_LOCALES.map((locale) => (
          <SelectItem key={locale} value={locale}>
            {LOCALE_FLAGS[locale]} {LOCALE_LABELS[locale]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
