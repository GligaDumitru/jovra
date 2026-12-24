"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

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
import type { DocumentText } from "@/lib/resume/document-text";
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
import type { ImportLabels, UploadLabels } from "@/lib/validations/upload";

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
  // The card prints in the resume's own language (spec 0013, AC-7).
  documentText: DocumentText;
};

// A fixed locale, not `undefined` — `toLocaleDateString(undefined, ...)`
// resolves to the *runtime's* default locale, which differs between the
// server (Node's own ICU default) and the client (the browser's
// navigator.language) whenever they don't happen to agree. That mismatch
// is exactly what a hydration error is: the server renders "25 Sept", the
// browser re-renders "Sep 25", React sees the text disagree and discards
// the whole subtree. Same reasoning src/lib/resume/format.ts's
// formatMonthYear already avoids by never calling toLocaleDateString at
// all — this fixes it the more minimal way (pin the locale) since this
// call only needs a short display date. The locale is the UI locale the
// server resolved, so both sides still format with the same one.
function formatDate(date: Date, locale: string) {
  return new Date(date).toLocaleDateString(locale, { month: "short", day: "numeric" });
}

export type DashboardLabels = {
  // The UI locale, for the card dates.
  locale: string;
  upload: UploadLabels;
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
  import: ImportLabels;
};

// Same scaled-preview thumbnail technique TemplatePicker uses — a real,
// live-rendered ResumePreview shrunk with CSS scale, not a static image.
// The preview mounts only once the box comes within one viewport height of
// the screen, and stays mounted after that, so a long list doesn't render
// and fit every card up front (spec 0012, AC-9). Until then, and in the
// server HTML, the box is the same size and empty.
function ResumeThumbnail({ resume }: { resume: DashboardResumeItem }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [nearScreen, setNearScreen] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    if (nearScreen || !box) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearScreen(true);
        }
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [nearScreen]);

  return (
    <div
      ref={boxRef}
      aria-hidden="true"
      data-resume-thumbnail=""
      className="h-40 w-full overflow-hidden rounded-md border border-border bg-background"
    >
      {nearScreen && (
        <div className="w-[310%] origin-top-left scale-[0.32]">
          <ResumePreview
            documentLanguage={resume.documentText.language}
            documentMessages={resume.documentText.messages}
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
      )}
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
  onRename: (id: string, name: string, previousName: string) => Promise<{ error?: string } | void>;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [name, setName] = useState(resume.name);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function commitRename() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === resume.name) {
      setName(resume.name);
      return;
    }
    const result = await onRename(resume.id, trimmed, resume.name);
    if (result?.error) {
      setName(resume.name);
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        {/* Not a real <Link>/<a>: ResumeThumbnail's preview can itself
        contain real <a> links, and nesting <a> inside <a> is invalid HTML. */}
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
        <p className="t-label text-muted-foreground">
          {formatMessage(labels.editedOn, { date: formatDate(resume.updatedAt, labels.locale) })}
          {resume.lastExportedAt &&
            formatMessage(labels.exportedOn, {
              date: formatDate(resume.lastExportedAt, labels.locale),
            })}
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

// Deliberately low-key — an insurance policy against a misclick, not a
// marketed feature. Archived resumes self-purge after 30 days regardless.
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

// Rename is optimistic local state; duplicate/delete/restore all
// re-fetch the server list via router.refresh() rather than
// hand-reconstructing a full resume shape client-side from a bare {id} —
// simpler, and this list is never large enough for the round trip to matter.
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

  // useState's initial value is only consulted on mount, so a fresh
  // `initialResumes` from router.refresh() wouldn't reach mounted state
  // without this render-phase setState (guarded by reference comparison).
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

  async function handleRename(id: string, name: string, previousName: string) {
    setResumes((current) =>
      current.map((resume) => (resume.id === id ? { ...resume, name } : resume)),
    );
    const result = await renameResumeAction(id, name);
    if (result?.error) {
      setResumes((current) =>
        current.map((resume) => (resume.id === id ? { ...resume, name: previousName } : resume)),
      );
      setError(result.error);
    }
    return result;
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
    // pb-24 clears the fixed MobileTabBar, which would otherwise sit on
    // top of the last row of content on a phone.
    <main className="flex flex-1 flex-col gap-6 px-6 py-8 pb-24 lg:pb-8">
      <div className="flex items-center justify-between">
        <h1 className="t-h1">{labels.title}</h1>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
            {labels.importFromPdf}
          </Button>
          {/* Hidden below lg — MobileTabBar's own "+ New" already covers
          plain resume creation there; Import resume has no equivalent. */}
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
        // md (768px), not sm — sm still fires on large phones with no
        // room for a real 2-up card grid.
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
        uploadLabels={labels.upload}
        labels={labels.import}
      />
    </main>
  );
}
