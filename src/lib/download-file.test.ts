// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadFile, ExportDownloadError } from "@/lib/download-file";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  URL.createObjectURL = vi.fn(() => "blob:fake-url");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("downloadFile", () => {
  it("throws when the response isn't ok", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 500,
      headers: new Headers(),
    } as Response);
    await expect(downloadFile("/api/export")).rejects.toThrow("500");
  });

  // covers: spec 0006 AC-9
  it("carries the status and the Retry-After seconds of a refusal", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({ "retry-after": "125" }),
    } as Response);

    const error = await downloadFile("/api/export").catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ExportDownloadError);
    expect(error).toMatchObject({ status: 429, retryAfterSeconds: 125 });
  });

  // covers: spec 0006 AC-9
  it.each([[null], ["Wed, 21 Oct 2026 07:28:00 GMT"], ["-5"], ["1.5"]])(
    "treats a Retry-After of %s as unknown",
    async (value) => {
      vi.mocked(fetch).mockResolvedValue({
        ok: false,
        status: 429,
        headers: new Headers(value === null ? {} : { "retry-after": value }),
      } as Response);

      await expect(downloadFile("/api/export")).rejects.toMatchObject({ retryAfterSeconds: null });
    },
  );

  it("triggers a download using the filename from Content-Disposition", async () => {
    const blob = new Blob(["pdf bytes"]);
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      blob: () => Promise.resolve(blob),
      headers: new Headers({ "content-disposition": 'attachment; filename="Ada-Lovelace.pdf"' }),
    } as unknown as Response);

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await downloadFile("/api/export");

    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake-url");
    clickSpy.mockRestore();
  });

  it("falls back to a generic filename when Content-Disposition is missing", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      blob: () => Promise.resolve(new Blob(["x"])),
      headers: new Headers(),
    } as unknown as Response);

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await downloadFile("/api/export");
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });
});
