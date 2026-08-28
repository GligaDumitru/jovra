import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";

import { verifyPassword } from "@/lib/auth/password";
import { connectToDatabase } from "@/lib/db";
import { loginSchema } from "@/lib/validations/auth";
import { UserModel } from "@/models/User";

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
      await UserModel.findOneAndUpdate(
        { email: user.email },
        {
          $setOnInsert: {
            email: user.email,
            name: user.name ?? user.email,
            emailVerifiedAt: new Date(),
          },
          $set: { githubId: account.providerAccountId, image: user.image ?? null },
        },
        { upsert: true },
      );

      return true;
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
