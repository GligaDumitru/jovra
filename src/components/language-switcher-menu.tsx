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

// router.refresh() after the cookie write, not a hard redirect — this can
// be triggered from anywhere in the app, so a redirect would lose the
// user's place.
export function LanguageSwitcherMenu({
  currentLocale,
  ariaLabel,
  defaultOpen,
}: {
  currentLocale: string;
  ariaLabel: string;
  // Set by language-switcher-trigger.tsx, which mounts this component in
  // response to the click that is meant to open it.
  defaultOpen?: boolean;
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
    <Select
      value={currentLocale}
      onValueChange={selectLocale}
      disabled={isPending}
      defaultOpen={defaultOpen}
    >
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
