import type { UploadLabels } from "@/lib/validations/upload";

// Upload strings for component tests, in place of the server resolved ones.
export const TEST_UPLOAD_LABELS: UploadLabels = {
  sizeHint: "Files up to 4 MB.",
  fileKindsHint: "DOCX or PDF. Files up to 4 MB.",
  fileTooLarge: "That file is too large. Try one under 4 MB.",
  uploadFailed: "Couldn't upload that file. Try again.",
  removeFailed: "Couldn't remove that photo.",
};
