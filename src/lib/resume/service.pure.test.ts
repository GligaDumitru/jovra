import { describe, expect, it, vi } from "vitest";

// service.ts unconditionally imports @/lib/db (which loads @/lib/env, real
// env-var validation that throws outside a configured Next.js process) and
// @/lib/auth/dal (which loads @/auth, NextAuth config with the same
// requirement) — mocked even in this "pure functions only" file, since
// importing the module at all runs those top-level imports regardless of
// which exports a given test actually calls.
vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn(), requireUser: vi.fn() }));

import { resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import { defaultPersonalDetails } from "@/lib/validations/resume";

describe("resolvePersonalDetails", () => {
  it("returns the full default object when given undefined (a brand-new draft)", () => {
    expect(resolvePersonalDetails(undefined)).toEqual(defaultPersonalDetails);
  });

  it("fills in missing fields (added after the resume was first saved) from defaults", () => {
    const stored = { fullName: "Ada" } as Partial<typeof defaultPersonalDetails>;
    const result = resolvePersonalDetails(stored);
    expect(result.fullName).toBe("Ada");
    expect(result.showDateOfBirth).toBe(false);
    expect(result.locale).toBe("");
  });

  it("keeps every field the document actually has, even falsy ones", () => {
    const stored = { fullName: "Ada", showDateOfBirth: true } as Partial<
      typeof defaultPersonalDetails
    >;
    expect(resolvePersonalDetails(stored).showDateOfBirth).toBe(true);
  });

  // Read-side backstop for the photo SSRF: every render surface, including
  // the /print pages Puppeteer loads for PDF export, resolves through here.
  it("drops a stored photo whose URL is not one we issued", () => {
    const stored = {
      photo: { url: "http://169.254.169.254/latest/meta-data/", pathname: "x.jpg" },
      showPhoto: true,
    } as Partial<typeof defaultPersonalDetails>;

    expect(resolvePersonalDetails(stored).photo).toBeNull();
  });

  it("keeps a stored photo that is a real blob URL", () => {
    const photo = {
      url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
      pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
    };
    const stored = { photo, showPhoto: true } as Partial<typeof defaultPersonalDetails>;

    expect(resolvePersonalDetails(stored).photo).toEqual(photo);
  });

  it("does not force showPhoto on for a photo it just dropped", () => {
    const stored = {
      photo: { url: "https://evil.test/a.jpg", pathname: "a.jpg" },
      // showPhoto genuinely absent, as on a legacy document.
    } as Partial<typeof defaultPersonalDetails>;

    expect(resolvePersonalDetails(stored).showPhoto).toBe(false);
  });

  it("forces showPhoto true for a legacy photo uploaded before the field existed", () => {
    const stored = {
      photo: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
        pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
      },
      // showPhoto genuinely absent from the stored document, not `false`.
    } as Partial<typeof defaultPersonalDetails>;
    expect(resolvePersonalDetails(stored).showPhoto).toBe(true);
  });

  it("does not override an explicit showPhoto: false even with a photo present", () => {
    const stored = {
      photo: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
        pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
      },
      showPhoto: false,
    };
    expect(resolvePersonalDetails(stored).showPhoto).toBe(false);
  });

  it("leaves showPhoto false when there's no photo at all", () => {
    const stored = { fullName: "Ada" } as Partial<typeof defaultPersonalDetails>;
    expect(resolvePersonalDetails(stored).showPhoto).toBe(false);
  });
});

describe("resolveLinks", () => {
  it("returns the resume's own links when it has any", () => {
    const links = [{ id: "1", label: "", url: "https://x.com", type: "other" as const }];
    expect(resolveLinks({ links, personalDetails: { website: "https://legacy.com" } })).toBe(links);
  });

  it("synthesizes a legacy website link when links is empty but website is set", () => {
    const result = resolveLinks({ links: [], personalDetails: { website: "https://old.com" } });
    expect(result).toEqual([
      { id: "legacy-website", label: "Website", url: "https://old.com", type: "other" },
    ]);
  });

  it("synthesizes a legacy website link when links is entirely absent", () => {
    const result = resolveLinks({ personalDetails: { website: "https://old.com" } });
    expect(result).toHaveLength(1);
  });

  it("returns an empty array when there are no links and no legacy website", () => {
    expect(resolveLinks({ links: [], personalDetails: {} })).toEqual([]);
  });

  it("returns an empty array when personalDetails itself is missing", () => {
    expect(resolveLinks({})).toEqual([]);
  });
});
