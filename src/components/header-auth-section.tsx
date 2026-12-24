import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";

import { AccountNavSlot } from "@/components/account-nav-slot";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth/dal";

// Signed-in: a single AccountNav element carries everything (theme,
// language, account settings, log out all live inside its dropdown once
// you're in the app shell — see that component's own comment) — the
// standalone ThemeToggle/LanguageSwitcher below are signed-out-only now.
export async function HeaderAuthSection() {
  const [session, currentLocale, t] = await Promise.all([
    getSession(),
    getLocale(),
    getTranslations("Header"),
  ]);

  if (session?.user) {
    return (
      <AccountNavSlot
        name={session.user.name ?? null}
        email={session.user.email ?? ""}
        image={session.user.image ?? null}
        currentLocale={currentLocale}
        labels={{
          account: t("account"),
          accountMenu: t("accountMenu"),
          accountSettings: t("accountSettings"),
          logOut: t("logOut"),
          language: t("language"),
          theme: t("theme"),
          themeSystem: t("themeSystem"),
          themeLight: t("themeLight"),
          themeDark: t("themeDark"),
        }}
      />
    );
  }

  return (
    <>
      {/* Below 640px the row is wider than a 375px phone (French more so),
      so the theme toggle is left out there and the page follows the system
      theme. Signed in visitors keep it in the account menu. */}
      <span className="hidden sm:contents">
        <ThemeToggle label={t("toggleTheme")} />
      </span>
      <LanguageSwitcher />
      <Link href="/login" className="t-body text-muted-foreground hover:text-foreground">
        {t("signIn")}
      </Link>
      <Link href="/builder/new">
        <Button size="sm">{t("createMyResume")}</Button>
      </Link>
    </>
  );
}
