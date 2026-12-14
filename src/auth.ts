import { randomBytes } from "node:crypto";

import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";

import { fetchGithubProfile, resolveGithubSignIn } from "@/lib/auth/github";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { logSecurityEvent, type SignInProvider } from "@/lib/auth/security-log";
import { consumeOnboardingClaimToken, verifyLoginLinkToken } from "@/lib/auth/service";
import { connectToDatabase } from "@/lib/db";
import {
  consumeAccountAttempt,
  consumeRateLimitForIp,
  refundAccountAttempt,
  refundRateLimitForIp,
} from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validations/auth";
import { UserModel } from "@/models/User";

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

// A bcrypt hash of a value nobody holds, for the sign-in paths that have
// no stored hash to compare against (see the credentials provider below).
// Hashed once per process on first use rather than at module load, so an
// import never pays for it, and over a random secret rather than a
// constant so it cannot be recognised in a heap dump or matched offline.
let decoyHash: Promise<string> | null = null;
function decoyPasswordHash(): Promise<string> {
  decoyHash ??= hashPassword(randomBytes(32).toString("hex"));
  return decoyHash;
}

// Tells loginAction that an attempt was refused by a limit rather than by a
// wrong password. Auth.js puts `code` in a URL on its own error path, so it
// says nothing about whether the account exists.
class RateLimitedSignin extends CredentialsSignin {
  code = "rate_limited";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  // 30 days is Auth.js's own default; stated here so it is a decision
  // rather than something inherited, and so the number sits next to the
  // revocation check in the jwt callback that bounds its blast radius.
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
  pages: {
    signIn: "/login",
  },
  providers: [
    GitHub({ userinfo: { request: fetchGithubProfile } }),
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (raw) => {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) {
          return null;
        }

        // Credential stuffing: this is the one provider where guessing is
        // the attack. Only *failed* attempts should cost budget — someone
        // signing in correctly over and over is not what is being limited,
        // and charging them for it would lock out the legitimate case long
        // before it inconvenienced anyone guessing. So the attempt is
        // reserved up front and refunded on success, rather than checked
        // first and charged later: concurrent attempts would all pass a
        // check while the count was still low.
        //
        // Two budgets, because either one alone has a hole: per address
        // misses a guesser with many addresses, per account misses one
        // trying a thousand accounts once each. The address is charged
        // first and stays charged when the account refuses.
        const { email } = parsed.data;
        if (
          !(await consumeRateLimitForIp("auth-attempt")).allowed ||
          !(await consumeAccountAttempt(email)).allowed
        ) {
          throw new RateLimitedSignin();
        }

        await connectToDatabase();
        const user = await UserModel.findOne({ email });
        // Old code's face-login branch bypassed bcrypt entirely — never skip it here.
        if (!user?.passwordHash || !user.emailVerifiedAt) {
          // Returning here without hashing would answer a different
          // question than intended: bcrypt at cost 12 takes on the order
          // of a quarter-second, so an immediate null tells the caller
          // "this address has no usable password account" — the exact
          // population credential stuffing wants to narrow to. Spend the
          // same work on a throwaway hash so every rejection costs alike.
          await verifyPassword(parsed.data.password, await decoyPasswordHash());
          logSecurityEvent({
            event: "sign_in_failed",
            provider: "credentials",
            reason: "unusable_account",
            userId: user?._id.toString(),
          });
          return null;
        }

        const valid = await verifyPassword(parsed.data.password, user.passwordHash);
        if (!valid) {
          logSecurityEvent({
            event: "sign_in_failed",
            provider: "credentials",
            reason: "wrong_password",
            userId: user._id.toString(),
          });
          return null;
        }

        await refundRateLimitForIp("auth-attempt");
        await refundAccountAttempt(email);

        return { id: user._id.toString(), email: user.email, name: user.name };
      },
    }),
    // Passwordless sign-in — a separate provider since "prove a password"
    // and "prove a mailed magic-link token" are different authorize() bodies.
    Credentials({
      id: "login-link",
      name: "Login link",
      credentials: { token: {} },
      authorize: async (raw) => {
        const token = typeof raw?.token === "string" ? raw.token : null;
        if (!token) {
          return null;
        }

        const result = await verifyLoginLinkToken(token);
        if ("error" in result) {
          logSecurityEvent({
            event: "sign_in_failed",
            provider: "login-link",
            reason: "invalid_token",
          });
          return null;
        }

        return { id: result.user._id.toString(), email: result.user.email, name: result.user.name };
      },
    }),
    // Onboarding handoff. This callback route is publicly reachable, so a
    // submitted email is never proof of anything — the only thing accepted
    // here is the short-lived single-use token claimEmail() bound to the
    // account it just created, consumed inside consumeOnboardingClaimToken.
    Credentials({
      id: "onboarding-claim",
      name: "Onboarding",
      credentials: { token: {} },
      authorize: async (raw) => {
        const token = typeof raw?.token === "string" ? raw.token : null;
        if (!token) {
          return null;
        }

        const result = await consumeOnboardingClaimToken(token);
        if ("error" in result) {
          logSecurityEvent({
            event: "sign_in_failed",
            provider: "onboarding-claim",
            reason: "invalid_token",
          });
          return null;
        }

        return {
          id: result.user._id.toString(),
          email: result.user.email,
          name: result.user.name,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "github") {
        return true;
      }

      return resolveGithubSignIn({
        githubId: account.providerAccountId,
        email: user.email ?? null,
        name: user.name ?? null,
        image: user.image ?? null,
        emailLookupFailed: profile?.emailLookupFailed === true,
      });
    },
    // Re-reads name/email/image from the DB on every check, not just at
    // sign-in — this app has no client-side SessionProvider/useSession(),
    // so NextAuth's usual update()-trigger refresh isn't wired up anywhere.
    // Without this, a profile edit (updateNameAction) writes straight to
    // MongoDB but the JWT — and therefore session.user.name everywhere,
    // including the header — stays frozen with whatever name was current
    // at sign-in until the session naturally expires or the user signs
    // back in. Costs one extra indexed lookup per session check; worth it
    // for a resume builder's traffic scale, and matches the DB-is-the-
    // source-of-truth assumption every other server-rendered page here
    // already makes.
    async jwt({ token, user, account }) {
      await connectToDatabase();
      // By identity, never by email: a linked GitHub account can report an
      // address that belongs to someone else here. For GitHub, `user.id` is
      // a random value Auth.js made up, so the GitHub id is the only key.
      const userId = user ? user.id : token.sub;
      const filter =
        user && account?.provider === "github"
          ? { githubId: account.providerAccountId }
          : userId
            ? { _id: userId }
            : null;
      const dbUser = filter ? await UserModel.findOne(filter).lean() : null;
      if (dbUser) {
        // `user` is only present on the sign-in call, so this records when
        // the credentials behind this session were actually proved. The
        // JWT's own `iat` can't serve: Auth.js re-signs the token on every
        // session check, so it always looks freshly issued.
        if (user) {
          token.authAt = Date.now();
        }

        // The revocation check. Returning null from this callback makes
        // Auth.js clear the session cookie and treat the request as signed
        // out — the only way to kill a stateless JWT before it expires. A
        // token predating the account's sessionsValidFrom (set by
        // resetPassword) is one of those the reset was meant to evict, and
        // so is a token from before this field existed, which carries no
        // authAt at all.
        const validFrom = dbUser.sessionsValidFrom?.getTime();
        if (validFrom && !(typeof token.authAt === "number" && token.authAt >= validFrom)) {
          return null;
        }

        token.sub = dbUser._id.toString();
        token.name = dbUser.name;
        token.email = dbUser.email;
        token.picture = dbUser.image ?? null;

        if (user && account) {
          logSecurityEvent({
            event: "sign_in",
            provider: account.provider as SignInProvider,
            userId: dbUser._id.toString(),
          });
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
  },
});
