"use client";

import Link from "next/link";
import { useState } from "react";

import { UploadCvDialog } from "@/components/marketing/upload-cv-dialog";
import { Button } from "@/components/ui/button";

// Replaces the old "Get started"/"Sign in" pair — sign-in is still one
// click away via the header, unchanged.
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
