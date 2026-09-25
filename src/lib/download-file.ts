"use client";

// A plain `<a href download>` gives no promise to await, which is why
// export buttons used to feel "stuck" during generation. Fetching as a
// blob gives callers a real promise to show a loading state against, at
// the cost of buffering the file in memory first — acceptable for an
// export that's at most a few hundred KB.
export async function downloadFile(url: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Export failed with status ${response.status}`);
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
