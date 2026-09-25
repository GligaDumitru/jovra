import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AccountNameForm } from "@/components/account/account-name-form";
import { LoadingSkeleton } from "@/components/ui/loading";
import { requireUser } from "@/lib/auth/dal";
import { getProfile } from "@/lib/auth/service";

export const metadata: Metadata = { title: "Account", robots: { index: false } };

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

  const profile = await getProfile(user.id);

  return (
    // pb-24 (extra below lg's own py-12) — clears the fixed MobileTabBar
    // (mobile-tab-bar.tsx) on a phone.
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12 pb-24 lg:pb-12">
      <h1 className="t-h1">Your account</h1>
      <AccountNameForm
        initialName={profile?.name ?? ""}
        labels={{ nameLabel: "Name", save: "Save", saving: "Saving…", saved: "Saved." }}
      />
      <dl className="t-body grid w-full max-w-sm grid-cols-[auto_1fr] gap-x-4 gap-y-3">
        <dt className="t-label text-muted-foreground">Email</dt>
        <dd className="t-body">{profile?.email}</dd>
        <dt className="t-label text-muted-foreground">Verified</dt>
        <dd className="t-body">{profile?.emailVerifiedAt ? "Yes" : "No"}</dd>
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
