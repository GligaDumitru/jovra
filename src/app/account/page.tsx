import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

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
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12">
      <h1 className="t-h1">Your account</h1>
      <dl className="grid w-full max-w-sm grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
        <dt className="t-label text-muted-foreground">Name</dt>
        <dd className="text-[13px]">{profile?.name}</dd>
        <dt className="t-label text-muted-foreground">Email</dt>
        <dd className="text-[13px]">{profile?.email}</dd>
        <dt className="t-label text-muted-foreground">Verified</dt>
        <dd className="text-[13px]">{profile?.emailVerifiedAt ? "Yes" : "No"}</dd>
      </dl>
    </main>
  );
}

function AccountSkeleton() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12">
      <div className="flex w-full max-w-sm flex-col gap-3">
        <LoadingSkeleton className="h-8 w-40" />
        <LoadingSkeleton className="h-6 w-full" />
        <LoadingSkeleton className="h-6 w-full" />
        <LoadingSkeleton className="h-6 w-full" />
      </div>
    </main>
  );
}
