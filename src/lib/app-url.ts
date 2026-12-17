import "server-only";

import { env } from "@/lib/env";

// The base URL every link and print page is built from (spec 0008, AC-4).
// APP_URL names the production domain in every Vercel environment, so on a
// preview a sign in link or the PDF print page would point at production.
// A preview uses the address Vercel gives that deployment instead. Only
// VERCEL_ENV === "preview" switches the base: production never builds a
// URL from VERCEL_URL, which is the deployment's own *.vercel.app host.
export function appUrl(): string {
  if (env.VERCEL_ENV === "preview" && env.VERCEL_URL) {
    return `https://${env.VERCEL_URL}`;
  }
  return env.APP_URL;
}
