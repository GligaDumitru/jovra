import { describe, expect, it } from "vitest";

import { isAllowedRenderRequest, isSameOriginRequest } from "@/lib/pdf/allowed-render-request";

const ORIGIN = "https://jovra.example.com";

describe("isAllowedRenderRequest", () => {
  it("allows the app's own origin, which is where the print page and its assets live", () => {
    expect(isAllowedRenderRequest(`${ORIGIN}/print/resume?resumeId=abc`, ORIGIN)).toBe(true);
    expect(isAllowedRenderRequest(`${ORIGIN}/_next/static/css/app.css`, ORIGIN)).toBe(true);
  });

  it("allows the blob store the avatar is served from", () => {
    expect(
      isAllowedRenderRequest(
        "https://store.public.blob.vercel-storage.com/resume-photos/a.jpg",
        ORIGIN,
      ),
    ).toBe(true);
  });

  it("allows inlined assets", () => {
    expect(isAllowedRenderRequest("data:image/png;base64,iVBORw0KGgo=", ORIGIN)).toBe(true);
    expect(isAllowedRenderRequest("about:blank", ORIGIN)).toBe(true);
  });

  // The export runs server-side, so an outbound request here is a request
  // made from inside the deployment's network.
  it("blocks cloud metadata and internal hosts", () => {
    expect(isAllowedRenderRequest("http://169.254.169.254/latest/meta-data/", ORIGIN)).toBe(false);
    expect(isAllowedRenderRequest("http://127.0.0.1:8080/admin", ORIGIN)).toBe(false);
    expect(isAllowedRenderRequest("http://10.1.2.3/internal", ORIGIN)).toBe(false);
  });

  it("blocks arbitrary third-party hosts, including over https", () => {
    expect(isAllowedRenderRequest("https://evil.test/collect?q=1", ORIGIN)).toBe(false);
    expect(isAllowedRenderRequest("https://fonts.googleapis.com/css", ORIGIN)).toBe(false);
  });

  it("blocks a host that merely looks like the blob store", () => {
    expect(
      isAllowedRenderRequest("https://public.blob.vercel-storage.com.evil.test/a.jpg", ORIGIN),
    ).toBe(false);
    expect(
      isAllowedRenderRequest("http://store.public.blob.vercel-storage.com/a.jpg", ORIGIN),
    ).toBe(false);
  });

  it("blocks a different scheme or port on the app's own host", () => {
    expect(isAllowedRenderRequest("http://jovra.example.com/print/resume", ORIGIN)).toBe(false);
    expect(isAllowedRenderRequest("https://jovra.example.com:8443/print/resume", ORIGIN)).toBe(
      false,
    );
  });

  it("blocks anything it cannot parse", () => {
    expect(isAllowedRenderRequest("not a url", ORIGIN)).toBe(false);
    expect(isAllowedRenderRequest("", ORIGIN)).toBe(false);
  });
});

// Unpinned, the blob branch matches the *shape* of a Vercel Blob public
// host, which is every tenant's store and not proof it is this one.
describe("isAllowedRenderRequest with a pinned blob hostname", () => {
  const PINNED = "store.public.blob.vercel-storage.com";

  it("allows the pinned store", () => {
    expect(isAllowedRenderRequest(`https://${PINNED}/resume-photos/a.jpg`, ORIGIN, PINNED)).toBe(
      true,
    );
  });

  it("blocks another tenant's store, which the unpinned check accepts", () => {
    const other = "https://someone-else.public.blob.vercel-storage.com/a.jpg";
    expect(isAllowedRenderRequest(other, ORIGIN)).toBe(true);
    expect(isAllowedRenderRequest(other, ORIGIN, PINNED)).toBe(false);
  });

  it("still requires https for the pinned store", () => {
    expect(isAllowedRenderRequest(`http://${PINNED}/a.jpg`, ORIGIN, PINNED)).toBe(false);
  });

  it("still allows the app's own origin and inlined assets", () => {
    expect(isAllowedRenderRequest(`${ORIGIN}/print/resume`, ORIGIN, PINNED)).toBe(true);
    expect(isAllowedRenderRequest("about:blank", ORIGIN, PINNED)).toBe(true);
  });

  it("blocks a host that merely ends with the pinned one", () => {
    expect(isAllowedRenderRequest(`https://evil-${PINNED}/a.jpg`, ORIGIN, PINNED)).toBe(false);
    expect(isAllowedRenderRequest(`https://${PINNED}.evil.test/a.jpg`, ORIGIN, PINNED)).toBe(false);
  });
});

// Which requests get the exporting user's cookies attached.
describe("isSameOriginRequest", () => {
  it("is true only for the app's own origin", () => {
    expect(isSameOriginRequest(`${ORIGIN}/print/resume`, ORIGIN)).toBe(true);
    expect(isSameOriginRequest(`${ORIGIN}/_next/static/css/app.css`, ORIGIN)).toBe(true);
  });

  it("is false for the blob store, which the filter still allows through", () => {
    expect(isSameOriginRequest("https://store.public.blob.vercel-storage.com/a.jpg", ORIGIN)).toBe(
      false,
    );
  });

  it("is false for a different scheme, host or port on an otherwise matching URL", () => {
    expect(isSameOriginRequest("http://jovra.example.com/print", ORIGIN)).toBe(false);
    expect(isSameOriginRequest("https://jovra.example.com:8443/print", ORIGIN)).toBe(false);
    expect(isSameOriginRequest("https://jovra.example.com.evil.test/print", ORIGIN)).toBe(false);
  });

  it("is false for anything unparseable, including the inlined-asset schemes", () => {
    expect(isSameOriginRequest("data:image/png;base64,iVBORw0KGgo=", ORIGIN)).toBe(false);
    expect(isSameOriginRequest("about:blank", ORIGIN)).toBe(false);
    expect(isSameOriginRequest("not a url", ORIGIN)).toBe(false);
  });
});
