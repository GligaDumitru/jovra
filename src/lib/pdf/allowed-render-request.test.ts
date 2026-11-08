import { describe, expect, it } from "vitest";

import { isAllowedRenderRequest } from "@/lib/pdf/allowed-render-request";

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
