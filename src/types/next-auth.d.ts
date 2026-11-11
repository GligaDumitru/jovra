import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    // When this session's credentials were proved, stamped at sign-in by
    // auth.ts's jwt callback. Compared against the user's
    // `sessionsValidFrom` on every session check to revoke tokens that a
    // password reset was meant to evict. Absent on tokens issued before
    // this existed, which the same check treats as revoked.
    authAt?: number;
  }
}
