import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";

import { verifyPassword } from "@/lib/auth/password";
import { verifyLoginLinkToken } from "@/lib/auth/service";
import { connectToDatabase } from "@/lib/db";
import { loginSchema } from "@/lib/validations/auth";
import { UserModel } from "@/models/User";

// Pending-link handoff window (src/lib/auth/service.ts's linkGithubAccount
// reads/validates the same field, GITHUB_LINK_TTL_MS lives here since this
// is where it's written).
const GITHUB_LINK_TTL_MS = 10 * 60 * 1000;

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [
    GitHub,
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (raw) => {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) {
          return null;
        }

        await connectToDatabase();
        const user = await UserModel.findOne({ email: parsed.data.email });
        // Old code's face-login branch bypassed bcrypt entirely — never skip it here.
        if (!user?.passwordHash || !user.emailVerifiedAt) {
          return null;
        }

        const valid = await verifyPassword(parsed.data.password, user.passwordHash);
        if (!valid) {
          return null;
        }

        return { id: user._id.toString(), email: user.email, name: user.name };
      },
    }),
    // Passwordless sign-in (login-wizard.tsx) — a second, independent
    // Credentials provider rather than overloading the one above, since
    // "prove a password" and "prove a mailed magic-link token" are
    // different authorize() bodies entirely.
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
          return null;
        }

        return { id: result.user._id.toString(), email: result.user.email, name: result.user.name };
      },
    }),
    // Onboarding wizard / Upload-my-CV — trusts the email with zero further
    // proof, which is only safe because claimEmailAction (the sole caller,
    // app/actions/auth.ts) already confirmed via claimEmail() that this
    // exact email was *just* created, atomically, in the same request. This
    // provider never runs against an email that already had an account.
    Credentials({
      id: "onboarding-claim",
      name: "Onboarding",
      credentials: { email: {} },
      authorize: async (raw) => {
        const email = typeof raw?.email === "string" ? raw.email : null;
        if (!email) {
          return null;
        }

        await connectToDatabase();
        const user = await UserModel.findOne({ email });
        if (!user) {
          return null;
        }

        return { id: user._id.toString(), email: user.email, name: user.name };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "github") {
        return true;
      }

      if (!user.email) {
        return false;
      }

      await connectToDatabase();
      const existing = await UserModel.findOne({ email: user.email });

      if (!existing) {
        await UserModel.create({
          email: user.email,
          name: user.name ?? user.email,
          emailVerifiedAt: new Date(),
          githubId: account.providerAccountId,
          image: user.image ?? null,
        });
        return true;
      }

      if (existing.githubId === account.providerAccountId) {
        existing.image = user.image ?? existing.image;
        await existing.save();
        return true;
      }

      // An account with this email exists but isn't linked to *this*
      // GitHub identity yet (a password-only account, or a different
      // GitHub account reporting the same email) — never link silently.
      // Stash the pending identity and send them to prove the existing
      // account's password first (src/app/link-account, linkGithubAccount
      // in service.ts). Auth.js's signIn callback accepts a redirect URL
      // string in place of true/false for exactly this kind of interstitial.
      existing.pendingGithubId = account.providerAccountId;
      existing.pendingGithubImage = user.image ?? null;
      existing.pendingGithubLinkExpiresAt = new Date(Date.now() + GITHUB_LINK_TTL_MS);
      await existing.save();

      return `/link-account?email=${encodeURIComponent(user.email)}`;
    },
    async jwt({ token, user }) {
      if (user?.email) {
        await connectToDatabase();
        const dbUser = await UserModel.findOne({ email: user.email }).lean();
        if (dbUser) {
          token.sub = dbUser._id.toString();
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
