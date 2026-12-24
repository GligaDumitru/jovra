// One file cap for every upload path (the resume photo, the dashboard
// import and the homepage "Upload my CV"), shared by the dialogs and the
// actions so the number a user reads is the number the server enforces.
//
// Decimal megabytes on purpose: it sits under next.config.ts's
// `bodySizeLimit: "4mb"` (4 MiB, 4,194,304 bytes), which leaves room for the
// multipart boundaries, part headers and the email field. Spec 0005, AC-1.
export const UPLOAD_MAX_BYTES = 4_000_000;

// The "4" in "4 MB", written the way the reader's locale writes numbers.
export function formatUploadMax(locale: string): string {
  return new Intl.NumberFormat(locale).format(UPLOAD_MAX_BYTES / 1_000_000);
}

// The few upload strings a dialog needs before (or instead of) a server
// reply, resolved on the server and passed down as props (this app does not
// use a client side translation provider, see src/lib/i18n/format.ts).
export type UploadLabels = {
  sizeHint: string;
  fileKindsHint: string;
  fileTooLarge: string;
  uploadFailed: string;
  removeFailed: string;
};

// The signed in import dialog's own text (`Dashboard.import`), used by the
// dashboard and the signed in home page.
export type ImportLabels = {
  title: string;
  description: string;
  chooseFile: string;
  chooseDifferentFile: string;
  fileInputLabel: string;
  reading: string;
  cancel: string;
  importing: string;
  import: string;
};
