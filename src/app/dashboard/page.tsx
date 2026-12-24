import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingSkeleton } from "@/components/ui/loading";
import type { Locale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/dal";
import { getImportLabels, getUploadLabels } from "@/lib/i18n/upload-messages";
import { getAllDocumentMessages } from "@/lib/resume/document-messages";
import { listUserResumes, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import {
  defaultLayoutSettings,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("dashboard"), robots: { index: false } };
}

// Signed-in only — anon drafts stay single-document, no dashboard access.
// The session read needs its own Suspense boundary, same as every other
// cookie-reading route.
export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardData />
    </Suspense>
  );
}

async function DashboardData() {
  const user = await requireUser();
  if (!user) {
    redirect("/login?callbackUrl=/dashboard");
  }

  const [resumes, t, locale, upload, importLabels, documentMessages] = await Promise.all([
    listUserResumes(),
    getTranslations("Dashboard"),
    getLocale(),
    getUploadLabels(),
    getImportLabels(),
    getAllDocumentMessages(),
  ]);
  const items = resumes.map((resume) => ({
    id: String(resume._id),
    name: resume.name || documentMessages[resume.documentLanguage as Locale].defaultName,
    templateId: resume.templateId ?? "minimal",
    accentColor: resume.accentColor ?? null,
    updatedAt: resume.updatedAt ?? new Date(),
    lastExportedAt: resume.lastExportedAt ?? null,
    personalDetails: resolvePersonalDetails(resume.personalDetails),
    links: resolveLinks(resume),
    employment: resume.employment ?? [],
    education: resume.education ?? [],
    skills: resume.skills ?? [],
    skillsShowLevel: resume.skillsShowLevel ?? true,
    languages: resume.languages ?? [],
    languagesShowLevel: resume.languagesShowLevel ?? true,
    customSections: resume.customSections ?? [],
    sectionOrder: resume.sectionOrder ?? defaultSectionOrder,
    textSettings: resume.textSettings ?? defaultTextSettings,
    layoutSettings: resume.layoutSettings ?? defaultLayoutSettings,
    documentText: {
      language: resume.documentLanguage as Locale,
      messages: documentMessages[resume.documentLanguage as Locale],
    },
  }));

  return (
    <DashboardShell
      initialResumes={items}
      labels={{
        locale,
        upload,
        title: t("title"),
        importFromPdf: t("importFromPdf"),
        newResume: t("newResume"),
        creatingResume: t("creatingResume"),
        // .raw(), not t() — these carry a {placeholder} resolved client-side
        // later; t() would try to ICU-interpolate it now and fail.
        editedOn: t.raw("editedOn"),
        exportedOn: t.raw("exportedOn"),
        duplicate: t("duplicate"),
        delete: t("delete"),
        renameAriaLabel: t.raw("renameAriaLabel"),
        recentlyDeleted: t("recentlyDeleted"),
        loading: t("loading"),
        nothingDeleted: t("nothingDeleted"),
        restoring: t("restoring"),
        restore: t("restore"),
        emptyHeadline: t("emptyHeadline"),
        emptyDescription: t("emptyDescription"),
        import: importLabels,
      }}
    />
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 px-6 py-8 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <Card key={i}>
          <CardContent className="flex flex-col gap-2">
            <LoadingSkeleton className="h-40 w-full rounded-md" />
            <LoadingSkeleton className="h-8 w-full" />
            <LoadingSkeleton className="h-2.5 w-2/3" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
