"use client";

import { LogOutIcon, MonitorIcon, MoonIcon, SettingsIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { useEffect, useState } from "react";

import { logoutAction } from "@/app/actions/auth";
import { LanguageSwitcherMenu } from "@/components/language-switcher-menu";
import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldContent, FieldDescription, FieldTitle } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { initialsFromNameOrEmail } from "@/lib/initials";

export type AccountNavLabels = {
  accountMenu: string;
  accountSettings: string;
  logOut: string;
  language: string;
  theme: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
};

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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label={labels.accountMenu} />}
      >
        <Avatar className="size-full">
          {image && <AvatarImage src={image} alt="" referrerPolicy="no-referrer" />}
          <AvatarFallback>{initialsFromNameOrEmail(name, email)}</AvatarFallback>
          <AvatarBadge className="bg-success" />
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" sideOffset={4} className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FieldContent className="min-w-0">
              {name && <FieldTitle className="truncate">{name}</FieldTitle>}
              <FieldDescription className="truncate">{email}</FieldDescription>
            </FieldContent>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <Field orientation="horizontal" className="px-3 py-2">
          <FieldTitle>{labels.theme}</FieldTitle>
          <ThemeToggleGroup labels={labels} />
        </Field>
        <Field orientation="horizontal" className="px-3 py-2">
          <FieldTitle>{labels.language}</FieldTitle>
          <LanguageSwitcherMenu currentLocale={currentLocale} ariaLabel={labels.language} />
        </Field>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem render={<Link href="/account" />} closeOnClick>
          <SettingsIcon aria-hidden="true" />
          {labels.accountSettings}
        </DropdownMenuLinkItem>
        <DropdownMenuItem onClick={() => void logoutAction()}>
          <LogOutIcon aria-hidden="true" />
          {labels.logOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ThemeToggleGroup({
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
    <ToggleGroup
      variant="outline"
      size="sm"
      spacing={0}
      value={mounted && theme ? [theme] : []}
      onValueChange={(next) => {
        if (next[0]) {
          setTheme(next[0]);
        }
      }}
    >
      {options.map(({ value, label, Icon }) => (
        <ToggleGroupItem key={value} value={value} aria-label={label}>
          <Icon aria-hidden="true" />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
