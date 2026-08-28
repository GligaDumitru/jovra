import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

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
      <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>
      <dl className="grid w-full max-w-sm grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Name</dt>
        <dd>{profile?.name}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>{profile?.email}</dd>
        <dt className="text-muted-foreground">Verified</dt>
        <dd>{profile?.emailVerifiedAt ? "Yes" : "No"}</dd>
      </dl>
    </main>
  );
}

function AccountSkeleton() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12">
      <div className="h-40 w-full max-w-sm animate-pulse rounded-lg bg-muted/50" />
    </main>
  );
}
