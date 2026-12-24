import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AccountNameForm } from "@/components/account/account-name-form";
import { LoadingSkeleton } from "@/components/ui/loading";
import { requireUser } from "@/lib/auth/dal";
import { getProfile } from "@/lib/auth/service";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("account"), robots: { index: false } };
}

export default function AccountPage() {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <AccountData />
    </Suspense>
  );
}

async function AccountData() {
  const user = await requireUser();
  if (!user) {
    redirect("/login?callbackUrl=/account");
  }

  const [profile, t] = await Promise.all([getProfile(user.id), getTranslations("Account")]);

  return (
    // pb-24 (extra below lg's own py-12) — clears the fixed MobileTabBar
    // (mobile-tab-bar.tsx) on a phone.
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12 pb-24 lg:pb-12">
      <h1 className="t-h1">{t("title")}</h1>
      <AccountNameForm
        initialName={profile?.name ?? ""}
        labels={{
          nameLabel: t("nameLabel"),
          save: t("save"),
          saving: t("saving"),
          saved: t("saved"),
        }}
      />
      <dl className="t-body grid w-full max-w-sm grid-cols-[auto_1fr] gap-x-4 gap-y-3">
        <dt className="t-label text-muted-foreground">{t("email")}</dt>
        <dd className="t-body">{profile?.email}</dd>
        <dt className="t-label text-muted-foreground">{t("verified")}</dt>
        <dd className="t-body">{profile?.emailVerifiedAt ? t("yes") : t("no")}</dd>
      </dl>
    </main>
  );
}

function AccountSkeleton() {
  return (
    // pb-24 (extra below lg's own py-12) — clears the fixed MobileTabBar
    // (mobile-tab-bar.tsx) on a phone.
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12 pb-24 lg:pb-12">
      <div className="flex w-full max-w-sm flex-col gap-3">
        <LoadingSkeleton className="h-8 w-40" />
        <LoadingSkeleton className="h-6 w-full" />
        <LoadingSkeleton className="h-6 w-full" />
        <LoadingSkeleton className="h-6 w-full" />
      </div>
    </main>
  );
}
