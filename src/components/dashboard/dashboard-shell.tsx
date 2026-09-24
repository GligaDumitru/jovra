"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  archiveResumeAction,
  createResumeAction,
  duplicateResumeAction,
  listArchivedResumesAction,
  renameResumeAction,
  restoreArchivedResumeAction,
  type ResumeSummary,
} from "@/app/actions/resume";
import { ResumePreview } from "@/components/builder/resume-preview";
import { ImportResumeDialog } from "@/components/dashboard/import-resume-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LoadingSkeleton } from "@/components/ui/loading";
import { formatMessage } from "@/lib/i18n/format";
import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  LanguageEntryInput,
  LayoutSettingsInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
  TemplateId,
  TextSettingsInput,
} from "@/lib/validations/resume";

export type DashboardResumeItem = {
  id: string;
  name: string;
  templateId: TemplateId;
  accentColor: string | null;
  updatedAt: Date;
  lastExportedAt: Date | null;
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  skillsShowLevel: boolean;
  languages: LanguageEntryInput[];
  languagesShowLevel: boolean;
  customSections: CustomSectionInput[];
  sectionOrder: string[];
  textSettings: TextSettingsInput;
  layoutSettings: LayoutSettingsInput;
};

function formatDate(date: Date) {
  return new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export type DashboardLabels = {
  title: string;
  importFromPdf: string;
  newResume: string;
  creatingResume: string;
  editedOn: string;
  exportedOn: string;
  duplicate: string;
  delete: string;
  renameAriaLabel: string;
  recentlyDeleted: string;
  loading: string;
  nothingDeleted: string;
  restoring: string;
  restore: string;
  emptyHeadline: string;
  emptyDescription: string;
};

// The scaled-preview thumbnail technique TemplatePicker already
// established (Epic 8a) — a real, live-rendered ResumePreview at a fixed
// pixel size shrunk with CSS scale, not a separate static-image render
// path. Same "one shared render, N presentations" reasoning as the rest
// of this app.
function ResumeThumbnail({ resume }: { resume: DashboardResumeItem }) {
  return (
    <div className="h-40 w-full overflow-hidden rounded-md border border-border bg-background">
      <div className="w-[310%] origin-top-left scale-[0.32]">
        <ResumePreview
          personalDetails={resume.personalDetails}
          links={resume.links}
          employment={resume.employment}
          education={resume.education}
          skills={resume.skills}
          skillsShowLevel={resume.skillsShowLevel}
          languages={resume.languages}
          languagesShowLevel={resume.languagesShowLevel}
          customSections={resume.customSections}
          sectionOrder={resume.sectionOrder}
          templateId={resume.templateId}
          accentColor={resume.accentColor}
          textSettings={resume.textSettings}
          layoutSettings={resume.layoutSettings}
        />
      </div>
    </div>
  );
}

function ResumeCard({
  resume,
  labels,
  onRename,
  onDuplicate,
  onDelete,
}: {
  resume: DashboardResumeItem;
  labels: DashboardLabels;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [name, setName] = useState(resume.name);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  function commitRename() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === resume.name) {
      setName(resume.name);
      return;
    }
    onRename(resume.id, trimmed);
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        {/* Not a real <Link> (an <a>): ResumeThumbnail renders a live
        ResumePreview, which can itself contain real <a> links (the
        resume's own LinkedIn/portfolio entries) — nesting an <a> inside
        an <a> is invalid HTML and threw a real hydration warning once a
        resume had any links. A button-role div with a router.push
        click/keyboard handler gets the same "click the card to open it"
        behavior without that nesting. */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => router.push(`/builder/${resume.id}`)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              router.push(`/builder/${resume.id}`);
            }
          }}
          className="cursor-pointer rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ResumeThumbnail resume={resume} />
        </div>
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitRename}
          aria-label={formatMessage(labels.renameAriaLabel, { name: resume.name })}
          className="h-8"
        />
        {/* Mono meta text (docs/restyle-backlog.md, Epic 6's Dashboard
        note) — the spec's own "mono meta" row under each document. */}
        <p className="t-label text-muted-foreground">
          {formatMessage(labels.editedOn, { date: formatDate(resume.updatedAt) })}
          {resume.lastExportedAt &&
            formatMessage(labels.exportedOn, { date: formatDate(resume.lastExportedAt) })}
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onDuplicate(resume.id);
              setBusy(false);
            }}
          >
            {labels.duplicate}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onDelete(resume.id);
              setBusy(false);
            }}
          >
            {labels.delete}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// Deliberately low-key, same as RecentlyDeletedPanel (Epic 4) — an
// insurance policy against a misclick, not a marketed feature. Archived
// resumes self-purge after 30 days (Resume.ts's own TTL index) regardless
// of whether anyone ever opens this panel.
function RecentlyDeletedResumes({
  labels,
  onRestore,
}: {
  labels: DashboardLabels;
  onRestore: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState<ResumeSummary[] | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  async function handleOpen() {
    setOpen(true);
    if (entries !== null) {
      return;
    }
    setLoading(true);
    const result = await listArchivedResumesAction();
    setEntries(result);
    setLoading(false);
  }

  async function handleRestore(id: string) {
    setRestoringId(id);
    await restoreArchivedResumeAction(id);
    setEntries((current) => current?.filter((entry) => entry.id !== id) ?? null);
    setRestoringId(null);
    onRestore();
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={handleOpen} className="self-start">
        {labels.recentlyDeleted}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3">
      <span className="t-body font-medium text-muted-foreground">{labels.recentlyDeleted}</span>
      {loading && (
        <div className="flex flex-col gap-2" role="status" aria-label={labels.loading}>
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <LoadingSkeleton className="h-4 w-32" />
              <LoadingSkeleton className="h-7 w-16 rounded-md" />
            </div>
          ))}
        </div>
      )}
      {!loading && entries?.length === 0 && (
        <p className="t-caption text-muted-foreground">{labels.nothingDeleted}</p>
      )}
      {entries?.map((entry) => (
        <div key={entry.id} className="t-body flex items-center justify-between gap-2">
          <span className="text-muted-foreground">{entry.name}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={restoringId === entry.id}
            onClick={() => handleRestore(entry.id)}
          >
            {restoringId === entry.id ? labels.restoring : labels.restore}
          </Button>
        </div>
      ))}
    </div>
  );
}

// Epic 7 — the dashboard: list, thumbnail, rename, duplicate, delete
// (soft, 30-day recoverable), and create new. Rename is optimistic local
// state (same debounce-free pattern as everywhere else autosave doesn't
// apply); duplicate/delete/restore all re-fetch the server list afterward
// via router.refresh() rather than hand-reconstructing a full
// thumbnail-ready resume shape client-side from a bare {id} action
// result — simpler, and this list is never large enough for the extra
// round trip to matter.
export function DashboardShell({
  initialResumes,
  labels,
}: {
  initialResumes: DashboardResumeItem[];
  labels: DashboardLabels;
}) {
  const [resumes, setResumes] = useState(initialResumes);
  const [creating, setCreating] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  // useState's initial value is only consulted on mount — router.refresh()
  // re-runs the server tree and hands this client component a fresh
  // `initialResumes` array, but that would never reach already-mounted
  // local state without this. React's own "adjusting state during
  // rendering" pattern (a render-phase setState guarded by a reference
  // comparison, not an effect) is what duplicate/restore rely on to bring a
  // server-created row into view after their refresh.
  const [prevInitialResumes, setPrevInitialResumes] = useState(initialResumes);
  if (initialResumes !== prevInitialResumes) {
    setPrevInitialResumes(initialResumes);
    setResumes(initialResumes);
  }

  async function handleCreate() {
    setCreating(true);
    setError(null);
    const result = await createResumeAction();
    setCreating(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    router.push(`/builder/${result.id}`);
  }

  function handleRename(id: string, name: string) {
    setResumes((current) =>
      current.map((resume) => (resume.id === id ? { ...resume, name } : resume)),
    );
    void renameResumeAction(id, name);
  }

  async function handleDuplicate(id: string) {
    const result = await duplicateResumeAction(id);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  async function handleDelete(id: string) {
    setResumes((current) => current.filter((resume) => resume.id !== id));
    const result = await archiveResumeAction(id);
    if (result?.error) {
      setError(result.error);
      router.refresh();
    }
  }

  function handleImported(id: string) {
    setImportOpen(false);
    router.push(`/builder/${id}`);
  }

  return (
    // pb-24 (extra below lg's own py-8) — clears the fixed MobileTabBar
    // (mobile-tab-bar.tsx), which would otherwise sit on top of this
    // page's last row of content on a phone.
    <main className="flex flex-1 flex-col gap-6 px-6 py-8 pb-24 lg:pb-8">
      <div className="flex items-center justify-between">
        <h1 className="t-h1">{labels.title}</h1>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
            {labels.importFromPdf}
          </Button>
          {/* Hidden below lg — MobileTabBar's own "+ New" action
          (mobile-tab-bar.tsx) already covers plain resume creation there;
          Import from PDF has no tab-bar equivalent, so it stays. */}
          <Button
            type="button"
            onClick={handleCreate}
            disabled={creating}
            className="hidden lg:inline-flex"
          >
            {creating ? labels.creatingResume : labels.newResume}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {error}
        </p>
      )}
      {resumes.length === 0 ? (
        // Doubles as the spec's dedicated "Empty state" screen (README:
        // dashed pages, headline, one action) — adapted copy, not the
        // literal mock text: the spec's CTA ("Paste a job posting")
        // implies a job-posting-driven resume-creation flow Jovra doesn't
        // have, so this points at the real "New resume"/"Import from PDF"
        // actions instead.
        <EmptyState
          headline={labels.emptyHeadline}
          description={labels.emptyDescription}
          action={
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
                {labels.importFromPdf}
              </Button>
              <Button type="button" onClick={handleCreate} disabled={creating}>
                {creating ? labels.creatingResume : labels.newResume}
              </Button>
            </div>
          }
        />
      ) : (
        // md (768px, true tablet width), not sm (640px) — sm still fires
        // on a lot of large phones, which don't have room for a real 2-up
        // card grid the way an actual tablet does.
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {resumes.map((resume) => (
            <ResumeCard
              key={resume.id}
              resume={resume}
              labels={labels}
              onRename={handleRename}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}
      <RecentlyDeletedResumes labels={labels} onRestore={() => router.refresh()} />
      <ImportResumeDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={handleImported}
      />
    </main>
  );
}
