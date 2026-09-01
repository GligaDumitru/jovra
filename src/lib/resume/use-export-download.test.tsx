// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/download-file", () => ({ downloadFile: vi.fn() }));
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { toast } from "@/components/ui/toast";
import { downloadFile } from "@/lib/download-file";
import { useExportDownload } from "@/lib/resume/use-export-download";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useExportDownload", () => {
  it("sets pending to the given id while the download is in flight, then clears it", async () => {
    let resolveDownload: () => void = () => {};
    vi.mocked(downloadFile).mockReturnValue(
      new Promise((resolve) => {
        resolveDownload = () => resolve(undefined);
      }),
    );
    const { result } = renderHook(() => useExportDownload());

    let promise!: Promise<void>;
    act(() => {
      promise = result.current.exportFile("pdf", "/api/export", "failed");
    });
    expect(result.current.pending).toBe("pdf");

    resolveDownload();
    await act(() => promise);
    expect(result.current.pending).toBeNull();
  });

  it("calls downloadFile with the given url", async () => {
    vi.mocked(downloadFile).mockResolvedValue(undefined);
    const { result } = renderHook(() => useExportDownload());
    await act(() => result.current.exportFile("docx", "/api/export-docx", "failed"));
    expect(downloadFile).toHaveBeenCalledWith("/api/export-docx");
  });

  it("shows an error toast and clears pending when the download fails", async () => {
    vi.mocked(downloadFile).mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useExportDownload());
    await act(() => result.current.exportFile("pdf", "/api/export", "Couldn't export."));

    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ type: "error", description: "Couldn't export." }),
    );
    await waitFor(() => expect(result.current.pending).toBeNull());
  });
});
