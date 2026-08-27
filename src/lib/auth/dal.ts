import { cache } from "react";
import "server-only";

import { auth } from "@/auth";

export const getSession = cache(async () => auth());

export async function requireUser() {
  const session = await getSession();
  if (!session?.user?.id) {
    return null;
  }
  return session.user;
}
