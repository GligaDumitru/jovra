"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { createResumeAction } from "@/app/actions/resume";
import { ImportResumeDialog } from "@/components/dashboard/import-resume-dialog";
import { Button } from "@/components/ui/button";
import { useUiText } from "@/lib/i18n/ui-text-context";
import type { ImportLabels, UploadLabels } from "@/lib/validations/upload";

// Same visual pair as HomeSignedOutCta ("show those 2 buttons as the
// same") — the difference is entirely behind the click: a signed-in
// visitor already has an account, so neither button should route through
// an auth/onboarding flow. "Create" goes straight to a new resume (the
// same createResumeAction + redirect dashboard-shell.tsx's own "New
// resume" button uses); "Upload" reuses the dashboard's own
// ImportResumeDialog (already signed-in-only) instead of the anonymous
// UploadCvDialog, which exists specifically to collect an email this
// visitor doesn't need to give again.
export function HomeSignedInCta({
  uploadLabels,
  importLabels,
}: {
  uploadLabels: UploadLabels;
  importLabels: ImportLabels;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const header = useUiText("Header");
  const marketing = useUiText("Marketing");
  const dashboard = useUiText("Dashboard");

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

  function handleImported(id: string) {
    setImportOpen(false);
    router.push(`/builder/${id}`);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-3">
        <Button type="button" onClick={handleCreate} disabled={creating}>
          {creating ? dashboard("creatingResume") : header("createMyResume")}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setImportOpen(true)}>
          {marketing("uploadMyCv")}
        </Button>
      </div>
      {error && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {error}
        </p>
      )}
      <ImportResumeDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={handleImported}
        uploadLabels={uploadLabels}
        labels={importLabels}
      />
    </div>
  );
}
