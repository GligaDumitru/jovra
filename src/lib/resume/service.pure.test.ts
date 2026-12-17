import { describe, expect, it, vi } from "vitest";

// service.ts unconditionally imports @/lib/db (which loads @/lib/env, real
// env-var validation that throws outside a configured Next.js process) and
// @/lib/auth/dal (which loads @/auth, NextAuth config with the same
// requirement) — mocked even in this "pure functions only" file, since
// importing the module at all runs those top-level imports regardless of
// which exports a given test actually calls.
vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn() }));
// rate-limit.ts reads env.VERCEL for its ip_missing log (spec 0008, AC-3).
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn(), requireUser: vi.fn() }));

import {
  resolveLinks,
  resolvePersonalDetails,
  toSharedPersonalDetails,
} from "@/lib/resume/service";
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

describe("toSharedPersonalDetails", () => {
  const photo = {
    url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
    pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
  };
  const stored = {
    ...defaultPersonalDetails,
    fullName: "Ada",
    dateOfBirth: "1815-12-10",
    maritalStatus: "Married",
    photo,
  };

  it("blanks a hidden date of birth, marital status and photo", () => {
    const shared = toSharedPersonalDetails({
      ...stored,
      showDateOfBirth: false,
      showMaritalStatus: false,
      showPhoto: false,
    });
    expect(shared.dateOfBirth).toBe("");
    expect(shared.maritalStatus).toBe("");
    expect(shared.photo).toBeNull();
    expect(shared.fullName).toBe("Ada");
  });

  it("keeps each of the three when it is shown", () => {
    const shared = toSharedPersonalDetails({
      ...stored,
      showDateOfBirth: true,
      showMaritalStatus: true,
      showPhoto: true,
    });
    expect(shared.dateOfBirth).toBe("1815-12-10");
    expect(shared.maritalStatus).toBe("Married");
    expect(shared.photo).toEqual(photo);
  });

  it("keeps a legacy photo that resolvePersonalDetails counts as shown", () => {
    const legacy = { ...stored } as Partial<typeof defaultPersonalDetails>;
    delete legacy.showPhoto;
    expect(toSharedPersonalDetails(resolvePersonalDetails(legacy)).photo).toEqual(photo);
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

  it("applies the link rule to the legacy website", () => {
    expect(resolveLinks({ personalDetails: { website: "javascript:alert(1)" } })).toEqual([]);
    expect(resolveLinks({ personalDetails: { website: "old.com" } })[0].url).toBe(
      "https://old.com",
    );
  });

  it("returns an empty array when personalDetails itself is missing", () => {
    expect(resolveLinks({})).toEqual([]);
  });
});
