"use client";

// A plain `<a href download>` gives the browser zero visibility into
// progress/completion — clicking it just fires a native download with no
// promise to await, which is why the export buttons used to feel "stuck"
// for however long PDF/DOCX generation actually takes server-side. Fetching
// as a blob instead gives callers a real promise to show a loading state
// against, at the cost of buffering the whole file in memory first — an
// acceptable trade for a resume/cover-letter/docx export, which is at most
// a few hundred KB.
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
