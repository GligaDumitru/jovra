"use client";

import { useState } from "react";

import { toast } from "@/components/ui/toast";
import { downloadFile } from "@/lib/download-file";

// One `pending` slot, keyed by an arbitrary caller-chosen id (e.g. "pdf" /
// "docx") — shared across every export button on a page so exporting one
// format doesn't need its own useState wired up at every call site, while
// still only disabling/relabeling the specific button that was clicked.
export function useExportDownload() {
  const [pending, setPending] = useState<string | null>(null);

  async function exportFile(id: string, url: string, errorMessage: string) {
    setPending(id);
    try {
      await downloadFile(url);
    } catch (error) {
      console.error(error);
      toast.add({
        id: `export-error-${id}`,
        type: "error",
        title: "EXPORT FAILED",
        description: errorMessage,
        timeout: 4000,
      });
    } finally {
      setPending(null);
    }
  }

  return { pending, exportFile };
}
