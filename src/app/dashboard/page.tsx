import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingSkeleton } from "@/components/ui/loading";
import { requireUser } from "@/lib/auth/dal";
import { listUserResumes, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import {
  defaultLayoutSettings,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

export const metadata: Metadata = { title: "My resumes", robots: { index: false } };

// Signed-in only (Epic 7's own scope decision — anon drafts stay
// single-document, no dashboard access). The session read is why this
// needs its own Suspense boundary, same reasoning as every other
// cookie-reading route in this app.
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

  const [resumes, t] = await Promise.all([listUserResumes(), getTranslations("Dashboard")]);
  const items = resumes.map((resume) => ({
    id: String(resume._id),
    name: resume.name || "Resume",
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
  }));

  return (
    <DashboardShell
      initialResumes={items}
      labels={{
        title: t("title"),
        importFromPdf: t("importFromPdf"),
        newResume: t("newResume"),
        creatingResume: t("creatingResume"),
        // .raw(), not t() — these carry a {placeholder} formatMessage()
        // resolves client-side once the real value (a date, a document
        // name) is known; t() would try to ICU-interpolate them itself and
        // error on the missing argument (confirmed: it silently renders
        // the literal "Dashboard.editedOn" key string instead of throwing).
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
