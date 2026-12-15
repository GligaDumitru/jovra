import "server-only";

import mammoth from "mammoth";

import { type DocxRejectReason, logSecurityEvent } from "@/lib/auth/security-log";
import type { UploadMessageKey } from "@/lib/i18n/upload-messages";
import { inspectDocx } from "@/lib/import/docx-check";
import { UPLOAD_MAX_BYTES } from "@/lib/validations/upload";

const PDF_MEDIA_TYPE = "application/pdf";
const DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const LEGACY_DOC_MEDIA_TYPE = "application/msword";

// Longer than any real resume; a document past it is refused before it
// can reach the model. Spec 0005, AC-4.
const IMPORT_TEXT_MAX = 50_000;
const PDF_SIGNATURE = Buffer.from("%PDF-", "latin1");
const PDF_SIGNATURE_WINDOW = 1_024;

type ImportAction = "importResumeAction" | "uploadCvAction";

export type CheckedImport =
  | { ok: true; kind: "pdf"; buffer: Buffer; filename: string }
  | { ok: true; kind: "docx"; text: string }
  | { ok: false; error: UploadMessageKey };

// A PDF may carry a little junk before its header, which readers accept,
// so the signature is looked for in the first kilobyte, not only at byte 0.
function hasPdfSignature(buffer: Buffer): boolean {
  return buffer.subarray(0, PDF_SIGNATURE_WINDOW).includes(PDF_SIGNATURE);
}

// The DOCX half of the import before the model call: the zip check, then
// mammoth. Returns the text, or the reason the file was refused.
async function extractDocxText(
  buffer: Buffer,
): Promise<{ ok: true; text: string } | { ok: false; reason: DocxRejectReason }> {
  const inspected = inspectDocx(buffer);
  if (!inspected.ok) {
    return inspected;
  }
  // A sound zip can still hold a document mammoth cannot read. That is a
  // broken file, not a server failure, so it is refused like one.
  try {
    const { value } = await mammoth.extractRawText({ buffer });
    return { ok: true, text: value };
  } catch {
    return { ok: false, reason: "zip_structure" };
  }
}

// Every check an imported file must pass before anything costly runs (the
// model, and on the homepage the account claim): the declared type, the
// size, the real bytes, and for a DOCX the zip structure and the extracted
// text. Spec 0005, AC-1 to AC-5.
export async function checkImportFile(file: File, action: ImportAction): Promise<CheckedImport> {
  if (file.type === LEGACY_DOC_MEDIA_TYPE) {
    return { ok: false, error: "legacyDoc" };
  }
  const isPdf = file.type === PDF_MEDIA_TYPE;
  const isDocx = file.type === DOCX_MEDIA_TYPE;
  if (!isPdf && !isDocx) {
    return { ok: false, error: "wrongFileType" };
  }
  if (file.size > UPLOAD_MAX_BYTES) {
    return { ok: false, error: "fileTooLarge" };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // file.size is the caller's claim too; the bytes actually read are what
  // count.
  if (buffer.length > UPLOAD_MAX_BYTES) {
    return { ok: false, error: "fileTooLarge" };
  }

  if (isPdf) {
    if (!hasPdfSignature(buffer)) {
      logSecurityEvent({ event: "upload_rejected", kind: "pdf", reason: "signature", action });
      return { ok: false, error: "wrongFileType" };
    }
    return { ok: true, kind: "pdf", buffer, filename: file.name };
  }

  const extracted = await extractDocxText(buffer);
  if (!extracted.ok) {
    return rejectDocx(buffer, extracted.reason, action);
  }
  const text = extracted.text.trim();
  if (!text) {
    return { ok: false, error: "emptyDocument" };
  }
  if (text.length > IMPORT_TEXT_MAX) {
    logSecurityEvent({ event: "upload_rejected", kind: "docx", reason: "text_length", action });
    return { ok: false, error: "textTooLong" };
  }
  return { ok: true, kind: "docx", text };
}

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function rejectDocx(buffer: Buffer, reason: DocxRejectReason, action: ImportAction): CheckedImport {
  // Not a zip at all is a wrong signature, like a PDF without `%PDF-`;
  // anything else is the zip check's own reason.
  const notZip = !buffer.subarray(0, 4).equals(ZIP_SIGNATURE);
  logSecurityEvent({
    event: "upload_rejected",
    kind: "docx",
    reason: notZip ? "signature" : reason,
    action,
  });
  const tooComplex = reason === "zip_entries" || reason === "zip_size";
  return { ok: false, error: tooComplex ? "fileTooComplex" : "wrongFileType" };
}
