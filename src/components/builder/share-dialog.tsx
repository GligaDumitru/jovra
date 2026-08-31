"use client";

import { useState, useSyncExternalStore, useTransition } from "react";

import { setSharingAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Toggle } from "@/components/ui/toggle";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useResumeUpdatedAtRef } from "@/lib/resume/resume-updated-at-context";

// window.location.origin doesn't exist during SSR and never changes once
// the page has loaded, so there's nothing to subscribe to — this only
// exists to give useSyncExternalStore an SSR-safe (null) snapshot for the
// server/first-client-render pass, matching React's own guidance against
// branching render output on `typeof window !== "undefined"` directly.
function subscribeToNothing() {
  return () => {};
}
function getOrigin() {
  return window.location.origin;
}
function getServerOrigin() {
  return null;
}

// Google-Docs-style redesign (2026-08-30, direct user feedback: the old
// always-inline toggle+link "takes so much space" in a toolbar that
// should mostly be edit/preview) — a single compact trigger button, all
// the actual settings live behind it in a modal. Same setSharingAction
// underneath, unchanged; only the presentation moved.
export function ShareDialog({
  labels,
  initialShareId,
  initialSharingEnabled,
}: {
  labels: BuilderLabels;
  initialShareId: string | null;
  initialSharingEnabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [shareId, setShareId] = useState(initialShareId);
  const [sharingEnabled, setSharingEnabled] = useState(initialSharingEnabled);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const origin = useSyncExternalStore(subscribeToNothing, getOrigin, getServerOrigin);
  const resumeId = useResumeId();
  const updatedAtRef = useResumeUpdatedAtRef();

  function toggle() {
    const next = !sharingEnabled;
    startTransition(async () => {
      const result = await setSharingAction(next, resumeId);
      if (result.error) {
        setError(result.error);
        return;
      }
      setError(null);
      setSharingEnabled(result.sharingEnabled);
      setShareId(result.shareId);
      if (updatedAtRef && result.updatedAt) {
        updatedAtRef.current = result.updatedAt;
      }
    });
  }

  const shareUrl = sharingEnabled && shareId && origin ? `${origin}/r/${shareId}` : null;

  async function copyLink() {
    if (!shareUrl) {
      return;
    }
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  // The switch alone (a knob with no text) can't communicate "on"/"off"
  // by itself, so the "Sharing on"/"Sharing off" copy stays as a visible
  // sibling label rather than folding into the switch, with a matching
  // aria-label on the switch itself for screen readers.
  const sharingLabel = sharingEnabled ? labels.sharingOn : labels.sharingOff;

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        {sharingEnabled ? labels.shared : labels.share}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{labels.shareTitle}</DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-3">
            <Toggle
              checked={sharingEnabled}
              onCheckedChange={toggle}
              disabled={isPending}
              aria-label={sharingLabel}
            />
            <span className="t-body text-muted-foreground">{sharingLabel}</span>
          </div>
          {shareUrl && (
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted px-3 py-2">
              <p className="t-caption min-w-0 flex-1 truncate text-muted-foreground">{shareUrl}</p>
              <Button type="button" variant="ghost" size="sm" onClick={copyLink}>
                {copied ? labels.copied : labels.copyLink}
              </Button>
            </div>
          )}
          {!sharingEnabled && (
            <p className="t-body text-muted-foreground">{labels.shareDisabledHint}</p>
          )}
          {error && (
            <p role="alert" aria-live="polite" className="t-body text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {labels.shareDone}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
