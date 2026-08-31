import { Schema, model, models, type InferSchemaType } from "mongoose";

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    // Optional: users who register via GitHub OAuth never set a password.
    passwordHash: { type: String, default: null },
    name: { type: String, required: true, trim: true },
    image: { type: String, default: null },
    // No `default` here deliberately — same bug class as Resume.shareId (see
    // its comment in src/models/Resume.ts): a sparse unique index only
    // excludes documents missing the field entirely, not ones explicitly set
    // to null, and `default: null` would write a real null into every
    // credentials-registered user (who never sets githubId at all).
    githubId: { type: String, unique: true, sparse: true },
    emailVerifiedAt: { type: Date, default: null },
    emailVerificationTokenHash: { type: String, default: null },
    emailVerificationTokenExpiresAt: { type: Date, default: null },
    passwordResetTokenHash: { type: String, default: null },
    passwordResetTokenExpiresAt: { type: Date, default: null },
    // Passwordless email-code sign-in — same hash-only token pattern as the
    // two fields above, just a short numeric code instead of a hex token.
    loginCodeHash: { type: String, default: null },
    loginCodeExpiresAt: { type: Date, default: null },
    // Caps brute-force guesses against the 1-in-a-million 6-digit space
    // within the code's own lifetime; requestLoginCode resets this on every
    // fresh send.
    loginCodeAttempts: { type: Number, default: 0 },
    // Resend cooldown — requestLoginCode no-ops (doesn't re-send or error)
    // if this is too recent, so nothing here needs its own TTL index.
    loginCodeLastSentAt: { type: Date, default: null },
    // Set on a GitHub sign-in whose email matches an existing account that
    // isn't linked to this GitHub identity yet — holds the pending identity
    // until /link-account's password check confirms the link (auth.ts's
    // signIn callback never links silently). Cleared on link or expiry.
    pendingGithubId: { type: String, default: null },
    pendingGithubImage: { type: String, default: null },
    pendingGithubLinkExpiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export type User = InferSchemaType<typeof userSchema>;

export const UserModel = models.User ?? model("User", userSchema);
