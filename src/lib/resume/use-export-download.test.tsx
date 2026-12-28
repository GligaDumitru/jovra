// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ro from "../../../messages/ro.json";

vi.mock("@/lib/download-file", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/download-file")>()),
  downloadFile: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { toast } from "@/components/ui/toast";
import { downloadFile, ExportDownloadError } from "@/lib/download-file";
import { useExportDownload } from "@/lib/resume/use-export-download";
import { EN_EXPORT_MESSAGES } from "@/lib/test/export-messages";

const ready = async () => true;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

async function failWith(error: unknown, kind: "resume" | "coverLetter" | "docx" = "resume") {
  vi.mocked(downloadFile).mockRejectedValue(error);
  const { result } = renderHook(() => useExportDownload(EN_EXPORT_MESSAGES, ready));
  await act(() => result.current.exportFile("pdf", "/api/export", kind));
  return vi.mocked(toast.add).mock.calls[0][0];
}

describe("useExportDownload", () => {
  it("sets pending to the given id while the download is in flight, then clears it", async () => {
    let resolveDownload: () => void = () => {};
    vi.mocked(downloadFile).mockReturnValue(
      new Promise((resolve) => {
        resolveDownload = () => resolve(undefined);
      }),
    );
    const { result } = renderHook(() => useExportDownload(EN_EXPORT_MESSAGES, ready));

    let promise!: Promise<void>;
    act(() => {
      promise = result.current.exportFile("pdf", "/api/export", "resume");
    });
    expect(result.current.pending).toBe("pdf");

    resolveDownload();
    await act(() => promise);
    expect(result.current.pending).toBeNull();
  });

  it("calls downloadFile with the given url", async () => {
    vi.mocked(downloadFile).mockResolvedValue(undefined);
    const { result } = renderHook(() => useExportDownload(EN_EXPORT_MESSAGES, ready));
    await act(() => result.current.exportFile("docx", "/api/export-docx", "docx"));
    expect(downloadFile).toHaveBeenCalledWith("/api/export-docx");
  });

  // covers: spec 0006 AC-9
  it("shows the translated title and the kind's message for a plain failure, then clears pending", async () => {
    vi.mocked(downloadFile).mockRejectedValue(new Error("network down"));
    const { result } = renderHook(() => useExportDownload(EN_EXPORT_MESSAGES, ready));
    await act(() => result.current.exportFile("pdf", "/api/export", "coverLetter"));

    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "error",
        title: "EXPORT FAILED",
        description: "Couldn't export your cover letter. Try again.",
      }),
    );
    await waitFor(() => expect(result.current.pending).toBeNull());
  });

  // covers: spec 0006 AC-9
  it.each([
    [403, "resume", "Couldn't export your resume. Try again."],
    [404, "docx", "Couldn't export your resume as DOCX. Try again."],
    [500, "coverLetter", "Couldn't export your cover letter. Try again."],
  ] as const)("maps %s to the %s message", async (status, kind, expected) => {
    const toastArgs = await failWith(new ExportDownloadError(status, null), kind);
    expect(toastArgs.description).toBe(expected);
  });

  // covers: spec 0006 AC-9
  it("says an export is already running on 409", async () => {
    const toastArgs = await failWith(new ExportDownloadError(409, null));
    expect(toastArgs.description).toBe(
      "An export is already running. Wait for it to finish, then try again.",
    );
  });

  // covers: spec 0006 AC-9
  it("says the export took too long on 504", async () => {
    const toastArgs = await failWith(new ExportDownloadError(504, null));
    expect(toastArgs.description).toBe("The export took too long. Try again.");
  });

  // covers: spec 0006 AC-15
  it.each(["resume", "coverLetter", "docx"] as const)(
    "says the server is busy on 503 for a %s export",
    async (kind) => {
      const toastArgs = await failWith(new ExportDownloadError(503, null), kind);
      expect(toastArgs.description).toBe(
        "The server is busy with other exports. Try again in a moment.",
      );
    },
  );

  // covers: spec 0006 AC-9
  it.each([
    [1, "Try again in 1 minute."],
    [60, "Try again in 1 minute."],
    [61, "Try again in 2 minutes."],
    [3600, "Try again in 60 minutes."],
  ])("turns a Retry-After of %s seconds into whole minutes", async (seconds, expected) => {
    const toastArgs = await failWith(new ExportDownloadError(429, seconds));
    expect(toastArgs.description).toContain(expected);
  });

  // covers: spec 0006 AC-9
  it("falls back to a wait with no number when Retry-After is unknown", async () => {
    const toastArgs = await failWith(new ExportDownloadError(429, null));
    expect(toastArgs.description).toBe("Too many exports for now. Try again in a little while.");
  });

  // covers: spec 0006 AC-9
  it("uses the locale's plural forms", async () => {
    const messages = { locale: "ro", messages: ro.Export };
    vi.mocked(downloadFile).mockRejectedValue(new ExportDownloadError(429, 20 * 60));
    const { result } = renderHook(() => useExportDownload(messages, ready));
    await act(() => result.current.exportFile("pdf", "/api/export", "resume"));

    expect(vi.mocked(toast.add).mock.calls[0][0]).toMatchObject({
      title: "EXPORT EȘUAT",
      description: expect.stringContaining("peste 20 de minute."),
    });
  });

  // Spec 0014, AC-9.
  it("downloads nothing when the step before the export says no", async () => {
    const { result } = renderHook(() => useExportDownload(EN_EXPORT_MESSAGES, async () => false));
    await act(() => result.current.exportFile("pdf", "/api/export", "resume"));
    expect(downloadFile).not.toHaveBeenCalled();
    expect(toast.add).not.toHaveBeenCalled();
    expect(result.current.pending).toBeNull();
  });
});
