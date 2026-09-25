import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { HomeSignedOutCta } from "@/components/marketing/home-signed-out-cta";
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

  return <HomeSignedOutCta />;
}
