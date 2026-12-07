"use client";

import type { Session } from "next-auth";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type MouseEvent, useState } from "react";

import { createResumeAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";

// Both dialogs are the heaviest thing on an otherwise static marketing
// page (their own Base UI dialog, form fields, and client references to
// importResumeAction/uploadCvAction), and nobody sees either until they
// click. ssr: false because there is nothing to prerender for a closed
// dialog — which is also why the session can stay off the render path.
const ImportResumeDialog = dynamic(
  () => import("@/components/dashboard/import-resume-dialog").then((m) => m.ImportResumeDialog),
  { ssr: false },
);

const UploadCvDialog = dynamic(
  () => import("@/components/marketing/upload-cv-dialog").then((m) => m.UploadCvDialog),
  { ssr: false },
);

// Signed-in and signed-out visitors get the same two buttons with the same
// labels — only what happens behind the click differs (see HomeCta). So
// this takes the session as an unresolved promise and awaits it inside the
// handlers instead of reading it during render: the real buttons ship in
// the prerendered shell, and nothing on screen is ever a skeleton of
// itself. The promise is already in flight before hydration finishes, so
// in practice the await inside a handler resolves immediately.
//
// No promise at all is the static-shell case (page.tsx's HeroCopyFallback,
// which is prerendered at build time where there is no request to read a
// cookie from): same markup, signed-out behaviour, and "Create my resume"
// stays a plain prefetched link that works before hydration.
export function HomeCtaButtons({ sessionPromise }: { sessionPromise?: Promise<Session | null> }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Which dialog the visitor's click asked for, kept separate from `open`
  // so the element survives its own close animation: once requested it
  // stays mounted, and only `open` toggles.
  const [dialog, setDialog] = useState<"import" | "upload" | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  async function handleCreate(event: MouseEvent<HTMLElement>) {
    // Cmd/ctrl/shift-click and middle-click belong to the browser: let the
    // href open /builder/new in its own tab or window untouched.
    if (!sessionPromise || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    // aria-disabled is advisory on an <a> — it does not stop a second
    // click, and a second click here would mean a second blank resume.
    if (creating) {
      return;
    }
    setCreating(true);
    setError(null);
    const session = await sessionPromise;
    if (!session?.user) {
      router.push("/builder/new");
      return;
    }
    const result = await createResumeAction();
    setCreating(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    router.push(`/builder/${result.id}`);
  }

  async function handleUpload() {
    const session = sessionPromise ? await sessionPromise : null;
    setDialog(session?.user ? "import" : "upload");
    setDialogOpen(true);
  }

  function handleImported(id: string) {
    setDialogOpen(false);
    router.push(`/builder/${id}`);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-3">
        {/* href is the signed-out destination and the no-JS fallback; the
            handler only diverts signed-in visitors past the wizard. */}
        <Button
          render={<Link href="/builder/new" />}
          onClick={handleCreate}
          aria-disabled={creating || undefined}
        >
          {creating ? "Creating…" : "Create my resume"}
        </Button>
        <Button type="button" variant="outline" onClick={handleUpload}>
          Upload my CV
        </Button>
      </div>
      {error && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {error}
        </p>
      )}
      {dialog === "import" && (
        <ImportResumeDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          onImported={handleImported}
        />
      )}
      {dialog === "upload" && <UploadCvDialog open={dialogOpen} onOpenChange={setDialogOpen} />}
    </div>
  );
}
