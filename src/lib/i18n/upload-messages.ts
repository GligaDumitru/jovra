import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import { formatUploadMax, type ImportLabels, type UploadLabels } from "@/lib/validations/upload";

// Every message the upload, import and photo actions return, in the
// caller's language (the `locale` cookie, through next-intl's request
// config). Spec 0005, AC-13.
export type UploadMessageKey =
  | "noFile"
  | "noPhotoFile"
  | "fileTooLarge"
  | "uploadFailed"
  | "removeFailed"
  | "wrongFileType"
  | "wrongPhotoType"
  | "legacyDoc"
  | "fileTooComplex"
  | "textTooLong"
  | "emptyDocument"
  | "noResume"
  | "tooManyUploads"
  | "tooManyRequests"
  | "signInToImport"
  | "aiNotConfigured"
  | "importFailed"
  | "importFailedSignedIn"
  | "invalidEmail"
  | "emailExists"
  | "signInFailed";

export type UploadMessage = (key: UploadMessageKey) => string;

// Resolved once per action call. `{max}` is filled for every key, so a
// message that does not use it simply ignores it.
export async function getUploadMessages(): Promise<UploadMessage> {
  const [t, locale] = await Promise.all([getTranslations("Uploads"), getLocale()]);
  const max = formatUploadMax(locale);
  return (key) => t(key, { max });
}

export async function getUploadLabels(): Promise<UploadLabels> {
  const [t, locale] = await Promise.all([getTranslations("Uploads"), getLocale()]);
  const max = formatUploadMax(locale);
  return {
    sizeHint: t("sizeHint", { max }),
    fileKindsHint: t("fileKindsHint", { max }),
    fileTooLarge: t("fileTooLarge", { max }),
    uploadFailed: t("uploadFailed"),
    removeFailed: t("removeFailed"),
  };
}

export async function getImportLabels(): Promise<ImportLabels> {
  const t = await getTranslations("Dashboard.import");
  return {
    title: t("title"),
    description: t("description"),
    chooseFile: t("chooseFile"),
    chooseDifferentFile: t("chooseDifferentFile"),
    fileInputLabel: t("fileInputLabel"),
    reading: t("reading"),
    cancel: t("cancel"),
    importing: t("importing"),
    import: t("import"),
  };
}
