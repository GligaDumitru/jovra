"use client";

import Link from "next/link";
import { useState } from "react";

import { UploadCvDialog } from "@/components/marketing/upload-cv-dialog";
import { Button } from "@/components/ui/button";

// The homepage's own two signed-out CTAs — "Create my resume" (same
// /builder/new wizard the header's CTA opens) and "Upload my CV" (a
// dedicated dialog, upload-cv-dialog.tsx). Replaces the old "Get started"
// (-> /register)/"Sign in" pair; sign-in is still one click away via the
// header, which keeps its own "Sign in" link unchanged.
export function HomeSignedOutCta() {
  const [uploadOpen, setUploadOpen] = useState(false);

  return (
    <div className="flex gap-3">
      <Link href="/builder/new">
        <Button>Create my resume</Button>
      </Link>
      <Button type="button" variant="secondary" onClick={() => setUploadOpen(true)}>
        Upload my CV
      </Button>
      <UploadCvDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  );
}
