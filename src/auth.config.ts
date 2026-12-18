import type { NextAuthConfig } from "next-auth";
import type { JWT } from "next-auth/jwt";

import { logSecurityEvent } from "@/lib/auth/security-log";
import { env } from "@/lib/env";

// The one base both Auth.js instances are built from (spec 0009, AC-3):
// the full one in src/auth.ts, which signs people in and checks the
// database on every session read, and the light one src/proxy.ts runs on
// every navigation, which never touches the database. Everything that
// decides how a session cookie is written and read lives here, so a
// cookie one of them mints is always one the other can read. Cookie names
// and trustHost are not set here: both instances take them from the same
// Auth.js defaults and environment, so they cannot drift apart either.
// Nothing in this file may import the database.

// How long an unused session lasts. Every visit renews it.
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

// How long a session lasts after the actual sign in, however often it is
// used. Without it, a stolen cookie that is used now and then never expires.
export const SIGN_IN_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

// Whether a token is past the 90 day cap, or carries no sign in time at
// all. Needs nothing but the token, so the proxy can enforce it too.
export function isPastSignInCap(token: JWT) {
  return typeof token.authAt !== "number" || Date.now() - token.authAt > SIGN_IN_MAX_AGE_MS;
}

export const authBaseConfig = {
  secret: env.AUTH_SECRET,
  // 30 days is Auth.js's own default; stated here so it is a decision
  // rather than something inherited, and so the number sits next to the
  // 90 day cap that bounds its blast radius.
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
  pages: {
    signIn: "/login",
  },
  providers: [],
  callbacks: {
    async session({ session, token }) {
      if (token.unavailable) {
        // Set to undefined, not deleted: next-auth fills a missing `user`
        // with the raw token, which would read as signed in.
        return Object.assign(session, { user: undefined });
      }
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;

// The proxy's config. Its jwt callback makes no database call, so a
// navigation costs no user lookup; the cookie still rolls, because the
// proxy keeps the auth() wrapper. A deleted user or a session revoked by
// sessionsValidFrom still passes here: the proxy is only an optimistic
// redirect, and getSession / requireUser run the full check in
// src/auth.ts on every page and action, which refuses them.
export const proxyAuthConfig = {
  ...authBaseConfig,
  callbacks: {
    ...authBaseConfig.callbacks,
    async jwt({ token }) {
      // Only the full check may say the database was out; a mark left in
      // the cookie by an earlier outage must not linger.
      delete token.unavailable;
      if (isPastSignInCap(token)) {
        logSecurityEvent({ event: "session_ended", reason: "expired", userId: token.sub });
        // Null makes Auth.js clear the cookie.
        return null;
      }
      return token;
    },
  },
} satisfies NextAuthConfig;
