import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth/dal";

export async function HomeCta() {
  const [session, t] = await Promise.all([getSession(), getTranslations("Marketing")]);

  if (session?.user) {
    return (
      <Link href="/account">
        <Button>{t("goToAccount")}</Button>
      </Link>
    );
  }

  return (
    <div className="flex gap-3">
      <Link href="/register">
        <Button>{t("getStarted")}</Button>
      </Link>
      <Link href="/login">
        <Button variant="secondary">{t("signIn")}</Button>
      </Link>
    </div>
  );
}
