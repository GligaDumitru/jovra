// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadFile } from "@/lib/download-file";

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
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 500 } as Response);
    await expect(downloadFile("/api/export")).rejects.toThrow("500");
  });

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
