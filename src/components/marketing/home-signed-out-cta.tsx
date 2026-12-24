"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useUiText } from "@/lib/i18n/ui-text-context";
import type { UploadLabels } from "@/lib/validations/upload";

// The dialog is the heaviest thing on an otherwise static marketing page
// (its own Base UI dialog, the form fields, and the client reference to
// uploadCvAction), and nobody sees it until they click. Loading it on
// demand keeps all of that out of the home page's initial bundle;
// ssr: false because there is nothing to prerender for a closed dialog.
const UploadCvDialog = dynamic(
  () => import("@/components/marketing/upload-cv-dialog").then((m) => m.UploadCvDialog),
  { ssr: false },
);

// Replaces the old "Get started"/"Sign in" pair — sign-in is still one
// click away via the header, unchanged.
export function HomeSignedOutCta({ uploadLabels }: { uploadLabels: UploadLabels }) {
  const [uploadOpen, setUploadOpen] = useState(false);
  // Separate from uploadOpen so the dialog element survives its own close
  // animation: once requested it stays mounted, and only `open` toggles.
  const [uploadRequested, setUploadRequested] = useState(false);
  const header = useUiText("Header");
  const marketing = useUiText("Marketing");

  function openUpload() {
    setUploadRequested(true);
    setUploadOpen(true);
  }

  return (
    <div className="flex gap-3">
      <Link href="/builder/new">
        <Button>{header("createMyResume")}</Button>
      </Link>
      <Button type="button" variant="secondary" onClick={openUpload}>
        {marketing("uploadMyCv")}
      </Button>
      {uploadRequested ? (
        <UploadCvDialog
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          uploadLabels={uploadLabels}
        />
      ) : null}
    </div>
  );
}
