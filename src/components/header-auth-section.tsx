import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { logoutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth/dal";

export async function HeaderAuthSection() {
  const [session, t] = await Promise.all([getSession(), getTranslations("Header")]);

  if (session?.user) {
    return (
      <>
        <Link href="/dashboard" className="t-body text-muted-foreground hover:text-foreground">
          {t("myResumes")}
        </Link>
        <Link href="/account" className="t-body text-muted-foreground hover:text-foreground">
          {session.user.name ?? session.user.email}
        </Link>
        <form action={logoutAction}>
          <Button type="submit" variant="outline" size="sm">
            {t("logOut")}
          </Button>
        </form>
      </>
    );
  }

  return (
    <>
      <Link href="/login" className="t-body text-muted-foreground hover:text-foreground">
        {t("signIn")}
      </Link>
      <Link href="/builder/new">
        <Button size="sm">{t("createMyResume")}</Button>
      </Link>
    </>
  );
}
