"use client";

import { ChevronDownIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { localeDisplayName } from "@/i18n/locales";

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
      // Must match the rendered SelectTrigger box, or it jumps on swap.
      className="flex h-9 w-36 shrink-0 cursor-pointer items-center justify-between gap-1.5 rounded-4xl border border-input bg-input/30 px-3 text-sm whitespace-nowrap outline-none select-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onClick={() => setOpened(true)}
    >
      {localeDisplayName(currentLocale)}
      <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}
