// The `Export` catalog keys (spec 0006, AC-9), shared by the server loader
// (export-messages.ts) and the client hook (use-export-download.ts). A
// plain module: a value exported from a "use client" file is only a client
// reference on the server.
export const EXPORT_MESSAGE_KEYS = [
  "failedTitle",
  "alreadyRunning",
  "tooMany",
  "tooManySoon",
  "timedOut",
  "busy",
  "resumeFailed",
  "coverLetterFailed",
  "docxFailed",
] as const;

export type ExportMessageKey = (typeof EXPORT_MESSAGE_KEYS)[number];

// The raw `Export` catalog and its locale, from getExportMessages().
export type ExportMessages = { locale: string; messages: Record<ExportMessageKey, string> };
