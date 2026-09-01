import { describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/auth";
import { requireUser } from "@/lib/auth/dal";

describe("requireUser", () => {
  it("returns null when there's no session", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect(await requireUser()).toBeNull();
  });

  it("returns null when the session has no user id", async () => {
    vi.mocked(auth).mockResolvedValue({ user: {} } as never);
    expect(await requireUser()).toBeNull();
  });

  it("returns the session's user when signed in", async () => {
    const user = { id: "u1", email: "a@b.com" };
    vi.mocked(auth).mockResolvedValue({ user } as never);
    expect(await requireUser()).toEqual(user);
  });
});
