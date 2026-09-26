"use client";

import { Menu } from "@base-ui/react/menu";
import { LogOutIcon, MonitorIcon, MoonIcon, SettingsIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { logoutAction } from "@/app/actions/auth";
import { LanguageSwitcherMenu } from "@/components/language-switcher-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type AccountNavLabels = {
  account: string;
  accountMenu: string;
  accountSettings: string;
  logOut: string;
  language: string;
  theme: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
};

function initials(name: string | null, email: string): string {
  if (name) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length > 0) {
      return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
    }
  }
  return email.slice(0, 2).toUpperCase();
}

// The full avatar+dropdown navbar only makes sense once you're "in" the app
// (dashboard, account settings) — everywhere else (marketing pages, the
// builder, which already has its own dedicated header row) gets a single
// "Account" button that routes here. Matches the user's own "only one
// button" spec for both states, rather than showing a redundant second
// affordance next to whatever a page's own nav already offers.
function isAppShellPath(pathname: string): boolean {
  return pathname.startsWith("/dashboard") || pathname.startsWith("/account");
}

export function AccountNav({
  name,
  email,
  image,
  currentLocale,
  labels,
}: {
  name: string | null;
  email: string;
  image: string | null;
  currentLocale: string;
  labels: AccountNavLabels;
}) {
  const pathname = usePathname();

  if (!isAppShellPath(pathname)) {
    return (
      <Link href="/dashboard">
        <Button variant="outline" size="sm">
          {labels.account}
        </Button>
      </Link>
    );
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={labels.accountMenu}
            className="overflow-hidden rounded-full"
          />
        }
      >
        {image ? (
          // Real profile photo (e.g. GitHub OAuth) when one exists — falls
          // back to initials otherwise. next/image isn't worth it for a
          // 38px avatar from an arbitrary external host.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
        ) : (
          <span className="t-caption font-semibold" aria-hidden="true">
            {initials(name, email)}
          </span>
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={4} className="isolate z-50">
          <Menu.Popup
            className={cn(
              "w-64 origin-(--transform-origin) rounded-lg bg-popover py-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100",
              "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            )}
          >
            <div className="px-3 py-2.5">
              {name && <p className="t-body truncate font-semibold">{name}</p>}
              <p className="t-caption truncate text-muted-foreground">{email}</p>
            </div>
            <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="t-body font-medium">{labels.theme}</span>
              <ThemeSegmentedControl labels={labels} />
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="t-body font-medium">{labels.language}</span>
              <LanguageSwitcherMenu currentLocale={currentLocale} ariaLabel={labels.language} />
            </div>
            <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
            <Menu.LinkItem
              render={<Link href="/account" />}
              closeOnClick
              className="t-body flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
            >
              <SettingsIcon aria-hidden="true" className="size-4" />
              {labels.accountSettings}
            </Menu.LinkItem>
            <Menu.Item
              onClick={() => void logoutAction()}
              className="t-body flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
            >
              <LogOutIcon aria-hidden="true" className="size-4" />
              {labels.logOut}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

// Explicit 3-way (system/light/dark), unlike the marketing/signed-out
// header's own ThemeToggle (a 2-state light/dark cycle) — this one needs
// "system" as a real selectable option, not just a silently-resolved
// default, so it reads `theme` (the set value) rather than `resolvedTheme`
// (the computed one) to know which option is active.
function ThemeSegmentedControl({
  labels,
}: {
  labels: Pick<AccountNavLabels, "themeSystem" | "themeLight" | "themeDark">;
}) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const options = [
    { value: "system", label: labels.themeSystem, Icon: MonitorIcon },
    { value: "light", label: labels.themeLight, Icon: SunIcon },
    { value: "dark", label: labels.themeDark, Icon: MoonIcon },
  ] as const;

  return (
    <div className="flex items-center gap-0.5 rounded-md bg-muted p-0.5">
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={mounted && theme === value}
          onClick={() => setTheme(value)}
          className={cn(
            "flex size-7 cursor-pointer items-center justify-center rounded outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            mounted && theme === value
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
        </button>
      ))}
    </div>
  );
}
