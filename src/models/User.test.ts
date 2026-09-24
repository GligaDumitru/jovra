import { describe, expect, it } from "vitest";

import { UserModel } from "@/models/User";

describe("UserModel schema validation", () => {
  it("accepts a document with email and name", () => {
    const doc = new UserModel({ email: "a@b.com", name: "Ada" });
    expect(doc.validateSync()).toBeUndefined();
  });

  it("requires an email", () => {
    const doc = new UserModel({ name: "Ada" });
    const error = doc.validateSync();
    expect(error?.errors.email).toBeDefined();
  });

  it("requires a name", () => {
    const doc = new UserModel({ email: "a@b.com" });
    const error = doc.validateSync();
    expect(error?.errors.name).toBeDefined();
  });

  it("lowercases the email", () => {
    const doc = new UserModel({ email: "ADA@EXAMPLE.COM", name: "Ada" });
    expect(doc.email).toBe("ada@example.com");
  });

  it("trims the email and name", () => {
    const doc = new UserModel({ email: "  a@b.com  ", name: "  Ada  " });
    expect(doc.email).toBe("a@b.com");
    expect(doc.name).toBe("Ada");
  });

  it("defaults passwordHash to null (GitHub-only accounts never set one)", () => {
    const doc = new UserModel({ email: "a@b.com", name: "Ada" });
    expect(doc.passwordHash).toBeNull();
  });

  it("has no default for githubId (a sparse unique index needs it truly absent)", () => {
    const doc = new UserModel({ email: "a@b.com", name: "Ada" });
    expect(doc.githubId).toBeUndefined();
  });

  it("defaults loginLinkTokenHash to null", () => {
    const doc = new UserModel({ email: "a@b.com", name: "Ada" });
    expect(doc.loginLinkTokenHash).toBeNull();
  });
});
