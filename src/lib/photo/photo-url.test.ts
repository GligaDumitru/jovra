import { describe, expect, it } from "vitest";

import { isTrustedPhotoPathname, isTrustedPhotoUrl } from "@/lib/photo/photo-url";

const UUID = "0f2a1b3c-4d5e-6f70-8192-a3b4c5d6e7f8";
const VALID_URL = `https://abc123store.public.blob.vercel-storage.com/resume-photos/${UUID}.jpg`;

describe("isTrustedPhotoUrl", () => {
  it("accepts a URL in the shape uploadPhotoAction stores", () => {
    expect(isTrustedPhotoUrl(VALID_URL)).toBe(true);
  });

  it("accepts a legacy blob name carrying Vercel's random suffix", () => {
    expect(
      isTrustedPhotoUrl(
        `https://s.public.blob.vercel-storage.com/resume-photos/${UUID}-Xk29aB.jpg`,
      ),
    ).toBe(true);
  });

  // The reason this predicate exists: the PDF export renders the photo
  // through Puppeteer, so whatever is here is fetched server-side.
  it("rejects the cloud metadata endpoint", () => {
    expect(
      isTrustedPhotoUrl("http://169.254.169.254/latest/meta-data/iam/security-credentials/"),
    ).toBe(false);
  });

  it("rejects loopback and private-range hosts", () => {
    expect(isTrustedPhotoUrl("http://localhost:3000/internal")).toBe(false);
    expect(isTrustedPhotoUrl("https://127.0.0.1/admin")).toBe(false);
    expect(isTrustedPhotoUrl("https://10.0.0.5/secrets")).toBe(false);
  });

  it("rejects non-http schemes", () => {
    expect(isTrustedPhotoUrl("file:///etc/passwd")).toBe(false);
    expect(isTrustedPhotoUrl(`data:image/jpeg;base64,/9j/4AAQ`)).toBe(false);
  });

  it("rejects plain http even on the blob host", () => {
    expect(isTrustedPhotoUrl(VALID_URL.replace("https:", "http:"))).toBe(false);
  });

  it("rejects a foreign host that merely contains the blob domain", () => {
    expect(
      isTrustedPhotoUrl(
        `https://public.blob.vercel-storage.com.evil.test/resume-photos/${UUID}.jpg`,
      ),
    ).toBe(false);
    expect(
      isTrustedPhotoUrl(
        `https://evil.test/public.blob.vercel-storage.com/resume-photos/${UUID}.jpg`,
      ),
    ).toBe(false);
  });

  // userinfo@host is the classic way to make a URL read as one host and
  // resolve as another.
  it("rejects credentials or a port in the authority", () => {
    expect(
      isTrustedPhotoUrl(
        `https://s.public.blob.vercel-storage.com@evil.test/resume-photos/${UUID}.jpg`,
      ),
    ).toBe(false);
    expect(isTrustedPhotoUrl(VALID_URL.replace(".com/", ".com:8080/"))).toBe(false);
  });

  it("rejects a blob URL pointing outside the resume-photos namespace", () => {
    expect(isTrustedPhotoUrl("https://s.public.blob.vercel-storage.com/../../etc/passwd")).toBe(
      false,
    );
    expect(isTrustedPhotoUrl(`https://s.public.blob.vercel-storage.com/invoices/${UUID}.jpg`)).toBe(
      false,
    );
  });

  it("rejects a non-jpg extension and a malformed uuid", () => {
    expect(
      isTrustedPhotoUrl(`https://s.public.blob.vercel-storage.com/resume-photos/${UUID}.svg`),
    ).toBe(false);
    expect(
      isTrustedPhotoUrl("https://s.public.blob.vercel-storage.com/resume-photos/not-a-uuid.jpg"),
    ).toBe(false);
  });

  it("rejects an unparseable value", () => {
    expect(isTrustedPhotoUrl("")).toBe(false);
    expect(isTrustedPhotoUrl("not a url at all")).toBe(false);
  });
});

describe("isTrustedPhotoPathname", () => {
  it("accepts the pathname uploadPhotoAction generates", () => {
    expect(isTrustedPhotoPathname(`resume-photos/${UUID}.jpg`)).toBe(true);
  });

  // del() runs against this value, so anything outside the namespace is
  // an arbitrary blob deletion.
  it("rejects a pathname outside the resume-photos namespace", () => {
    expect(isTrustedPhotoPathname(`invoices/${UUID}.jpg`)).toBe(false);
    expect(isTrustedPhotoPathname(`../resume-photos/${UUID}.jpg`)).toBe(false);
    expect(isTrustedPhotoPathname(`resume-photos/../../secret.jpg`)).toBe(false);
    expect(isTrustedPhotoPathname("")).toBe(false);
  });
});
