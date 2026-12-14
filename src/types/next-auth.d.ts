import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface User {
    // When a password sign-in started checking the password. Only passed
    // from its authorize() to the jwt callback; never stored or sent.
    provedAt?: number;
  }

  interface Session {
    // Absent while the database cannot be reached: `auth()` then returns a
    // session object with no user, so check `session?.user`, not `session`.
    user?: {
      id: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    // When this session's credentials were proved, stamped at sign-in by
    // auth.ts's jwt callback. Compared against the user's
    // `sessionsValidFrom` on every session check to revoke tokens that a
    // password reset was meant to evict, and against the maximum session
    // age. Absent on tokens issued before this existed, which are ended.
    authAt?: number;
    // Set when the database could not be reached to check this session, so
    // the request counts as signed out while the cookie survives. Removed
    // again at the start of the next check.
    unavailable?: true;
  }
}
