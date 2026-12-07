"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { setLocaleAction } from "@/app/actions/locale";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { localeDisplayName, SUPPORTED_LOCALES } from "@/i18n/locales";

const LOCALE_ITEMS = SUPPORTED_LOCALES.map((locale) => ({
  value: locale as string,
  label: localeDisplayName(locale),
}));

export function LanguageSwitcherMenu({
  currentLocale,
  ariaLabel,
  defaultOpen,
}: {
  currentLocale: string;
  ariaLabel: string;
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
      items={LOCALE_ITEMS}
      value={currentLocale}
      onValueChange={selectLocale}
      disabled={isPending}
      defaultOpen={defaultOpen}
    >
      <SelectTrigger className="w-36 shrink-0" aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="center">
        <SelectGroup>
          {LOCALE_ITEMS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
