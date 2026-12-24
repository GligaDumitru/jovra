import type { ImportLabels, UploadLabels } from "@/lib/validations/upload";

import en from "../../../messages/en.json";

// Upload strings for component tests, in place of the server resolved ones.
export const TEST_UPLOAD_LABELS: UploadLabels = {
  sizeHint: "Files up to 4 MB.",
  fileKindsHint: "DOCX or PDF. Files up to 4 MB.",
  fileTooLarge: "That file is too large. Try one under 4 MB.",
  uploadFailed: "Couldn't upload that file. Try again.",
  removeFailed: "Couldn't remove that photo.",
};

// The import dialog's text, straight from the English catalog.
export const TEST_IMPORT_LABELS: ImportLabels = en.Dashboard.import;
