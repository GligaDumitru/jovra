"use client";

import { useState } from "react";

import { toast } from "@/components/ui/toast";
import { downloadFile, ExportDownloadError } from "@/lib/download-file";
import type { ExportMessages } from "@/lib/i18n/export-message-keys";
import { formatPlural } from "@/lib/i18n/format";

export type ExportKind = "resume" | "coverLetter" | "docx";

const FAILED_KEY = {
  resume: "resumeFailed",
  coverLetter: "coverLetterFailed",
  docx: "docxFailed",
} as const;

// One `pending` slot, keyed by an arbitrary caller-chosen id (e.g. "pdf" /
// "docx") — shared across every export button on a page so exporting one
// format doesn't need its own useState wired up at every call site, while
// still only disabling/relabeling the specific button that was clicked.
//
// A refusal gets its own translated message (spec 0006, AC-9): 409 is an
// export already running, 429 says how long to wait from Retry-After, 504
// is a timeout, 503 is a server instance busy with other renders (AC-15),
// and anything else (403, 404, 500, no network) falls back
// to the message for the kind of file. The messages arrive as a prop
// (the app has no NextIntlClientProvider); the one plural message is
// formatted here with formatPlural.
//
// `beforeExport` runs first, with the button already busy; the export does
// not start when it resolves to false (spec 0014, AC-9).
export function useExportDownload(
  { locale, messages }: ExportMessages,
  beforeExport: () => Promise<boolean>,
) {
  const [pending, setPending] = useState<string | null>(null);

  function messageFor(error: unknown, kind: ExportKind): string {
    if (error instanceof ExportDownloadError) {
      if (error.status === 409) {
        return messages.alreadyRunning;
      }
      if (error.status === 429) {
        return error.retryAfterSeconds === null
          ? messages.tooManySoon
          : formatPlural(
              messages.tooMany,
              locale,
              "minutes",
              Math.max(1, Math.ceil(error.retryAfterSeconds / 60)),
            );
      }
      if (error.status === 504) {
        return messages.timedOut;
      }
      if (error.status === 503) {
        return messages.busy;
      }
    }
    return messages[FAILED_KEY[kind]];
  }

  async function exportFile(id: string, url: string, kind: ExportKind) {
    setPending(id);
    try {
      if (!(await beforeExport())) {
        return;
      }
      await downloadFile(url);
    } catch (error) {
      console.error(error);
      toast.add({
        id: `export-error-${id}`,
        type: "error",
        title: messages.failedTitle,
        description: messageFor(error, kind),
        timeout: 4000,
      });
    } finally {
      setPending(null);
    }
  }

  return { pending, exportFile };
}
