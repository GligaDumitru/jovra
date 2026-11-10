"use client";

import dynamic from "next/dynamic";

import type { AccountNavLabels } from "@/components/account-nav";

// AccountNav only ever renders for a signed-in visitor, but it used to sit
// in every route's initial bundle — it and its dependencies (the Base UI
// menu, the language Select, the logout action) are the largest client
// payload on the signed-out marketing pages, where none of it can run.
// A client-side dynamic import is what actually moves it into its own
// chunk; the same import written in the server component above does not
// code-split. SSR stays on, so a signed-in visitor still gets the menu in
// the server-rendered HTML.
const AccountNav = dynamic(() => import("@/components/account-nav").then((m) => m.AccountNav));

export function AccountNavSlot(props: {
  name: string | null;
  email: string;
  image: string | null;
  currentLocale: string;
  labels: AccountNavLabels;
}) {
  return <AccountNav {...props} />;
}
