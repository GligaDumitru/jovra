"use client";

import { ChevronDownIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { LOCALE_FLAGS, type Locale } from "@/i18n/locales";

// The real switcher is a Base UI Select, which drags in the whole popover
// stack (positioning, collision detection, focus management) — ~80KB that
// a marketing visitor almost never opens. This placeholder is the same box
// with none of that behind it; the first click swaps in the real control
// already open, so one click still gets you the list.
const LanguageSwitcherMenu = dynamic(() =>
  import("@/components/language-switcher-menu").then((m) => m.LanguageSwitcherMenu),
);

export function LanguageSwitcherTrigger({
  currentLocale,
  ariaLabel,
}: {
  currentLocale: string;
  ariaLabel: string;
}) {
  const [opened, setOpened] = useState(false);

  if (opened) {
    return <LanguageSwitcherMenu currentLocale={currentLocale} ariaLabel={ariaLabel} defaultOpen />;
  }

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      // Mirrors SelectTrigger's box under the header's own overrides
      // (borderless, px-2) so swapping in the real control doesn't move
      // anything next to it.
      className="t-body flex h-[38px] w-fit shrink-0 cursor-pointer items-center justify-between gap-1 rounded-sm px-2 whitespace-nowrap outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
      onClick={() => setOpened(true)}
    >
      {LOCALE_FLAGS[currentLocale as Locale] ?? LOCALE_FLAGS.en}
      <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}
