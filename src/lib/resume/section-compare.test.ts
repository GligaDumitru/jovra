// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { sameSection } from "@/lib/resume/section-compare";
import { sanitizeHtml } from "@/lib/sanitize-html";
import { defaultEmploymentEntry, defaultPersonalDetails } from "@/lib/validations/resume";

const job = (description: string) => [{ ...defaultEmploymentEntry, id: "j1", description }];

// Spec 0014, "Comparing values".
describe("sameSection", () => {
  it("sees through what the server does to a value before it stores it", () => {
    const link = { id: "l1", label: "Site", type: "other" };
    expect(
      sameSection("links", [{ ...link, url: "ada.dev " }], [{ ...link, url: "https://ada.dev" }]),
    ).toBe(true);
    const typed =
      '<p>Led <strong>5</strong></p><script>x</script><p><a href="https://a.b">a</a></p>';
    expect(sameSection("employment", job(typed), job(sanitizeHtml(typed)))).toBe(true);
  });

  it("ignores the photo, which autosave never writes", () => {
    const photo = { url: "https://x.test/a.jpg", pathname: "a.jpg" };
    expect(
      sameSection("personalDetails", defaultPersonalDetails, { ...defaultPersonalDetails, photo }),
    ).toBe(true);
    expect(
      sameSection("personalDetails", defaultPersonalDetails, {
        ...defaultPersonalDetails,
        showPhoto: true,
      }),
    ).toBe(false);
  });

  it("tells different content apart", () => {
    expect(sameSection("employment", job("<p>a</p>"), job("<p>b</p>"))).toBe(false);
  });

  it("only matches a value that does not parse to an identical one", () => {
    const invalid = { ...defaultPersonalDetails, email: "not an email" };
    expect(sameSection("personalDetails", invalid, { ...invalid })).toBe(true);
    expect(sameSection("personalDetails", invalid, { ...invalid, fullName: "A" })).toBe(false);
  });
});
