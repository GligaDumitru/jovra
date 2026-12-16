"use client";

// A plain `<a href download>` gives no promise to await, which is why
// export buttons used to feel "stuck" during generation. Fetching as a
// blob gives callers a real promise to show a loading state against, at
// the cost of buffering the file in memory first — acceptable for an
// export that's at most a few hundred KB.
// Carries what the caller needs to pick a message: the status, and how
// long a 429 asks to wait (spec 0006, AC-9).
export class ExportDownloadError extends Error {
  readonly status: number;
  readonly retryAfterSeconds: number | null;

  constructor(status: number, retryAfterSeconds: number | null) {
    super(`Export failed with status ${status}`);
    this.name = "ExportDownloadError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// Retry-After as whole seconds; the HTTP date form, or anything else, is
// treated as unknown.
function parseRetryAfter(value: string | null): number | null {
  return value !== null && /^\d+$/.test(value.trim()) ? Number(value.trim()) : null;
}

export async function downloadFile(url: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new ExportDownloadError(
      response.status,
      parseRetryAfter(response.headers.get("retry-after")),
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition");
  const filename = disposition?.match(/filename="([^"]+)"/)?.[1] ?? "download";

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(blobUrl);
}
