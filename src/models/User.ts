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
  },
  { timestamps: true },
);

export type User = InferSchemaType<typeof userSchema>;

export const UserModel = models.User ?? model("User", userSchema);
