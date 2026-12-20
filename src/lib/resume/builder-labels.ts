import { getTranslations } from "next-intl/server";

import { getExportMessages } from "@/lib/i18n/export-messages";
import { getUploadLabels } from "@/lib/i18n/upload-messages";

// Resolved once per request and prop-drilled down through BuilderShell —
// this app prop-drills translated chrome strings rather than using a
// context provider (see src/lib/i18n/format.ts).
export async function getBuilderLabels() {
  const [b, s, upload, exportMessages] = await Promise.all([
    getTranslations("Builder"),
    getTranslations("ShareDialog"),
    getUploadLabels(),
    getExportMessages(),
  ]);
  return {
    myResumes: b("myResumes"),
    untitled: b("untitled"),
    // .raw(), not b() — carries a {name} placeholder resolved client-side
    // via formatMessage(), since b() alone would error on the missing arg.
    renameAriaLabel: b.raw("renameAriaLabel"),
    documentNameAriaLabel: b("documentNameAriaLabel"),
    edit: b("edit"),
    preview: b("preview"),
    customize: b("customize"),
    expandAll: b("expandAll"),
    collapseAll: b("collapseAll"),
    coverLetter: b("coverLetter"),
    personalDetailsTitle: b("personalDetailsTitle"),
    personalDetailsDescription: b("personalDetailsDescription"),
    linksTitle: b("linksTitle"),
    linksDescription: b("linksDescription"),
    experienceTitle: b("experienceTitle"),
    experienceDescription: b("experienceDescription"),
    educationTitle: b("educationTitle"),
    educationDescription: b("educationDescription"),
    skillsTitle: b("skillsTitle"),
    skillsDescription: b("skillsDescription"),
    languagesTitle: b("languagesTitle"),
    languagesDescription: b("languagesDescription"),
    customSectionTitle: b("customSectionTitle"),
    addCustomSection: b("addCustomSection"),
    editorLoadFailed: b("editorLoadFailed"),
    exportPdf: b("exportPdf"),
    exportDocx: b("exportDocx"),
    exportingPdf: b("exportingPdf"),
    exportingDocx: b("exportingDocx"),
    share: s("share"),
    shared: s("shared"),
    shareTitle: s("title"),
    sharingOn: s("sharingOn"),
    sharingOff: s("sharingOff"),
    copyLink: s("copyLink"),
    copied: s("copied"),
    shareDisabledHint: s("disabledHint"),
    shareDone: s("done"),
    shareNewLink: s("newLink"),
    shareNewLinkCreated: s("newLinkCreated"),
    shareExpiresHint: s("expiresHint"),
    upload,
    exportMessages,
  };
}

export type BuilderLabels = Awaited<ReturnType<typeof getBuilderLabels>>;
