"use client";

import { useState, useSyncExternalStore, useTransition } from "react";

import { rotateShareLinkAction, setSharingAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useResumeUpdatedAtRef } from "@/lib/resume/resume-updated-at-context";

// window.location.origin doesn't exist during SSR; this just gives
// useSyncExternalStore an SSR-safe null snapshot for the first render.
function subscribeToNothing() {
  return () => {};
}
function getOrigin() {
  return window.location.origin;
}
function getServerOrigin() {
  return null;
}

// A compact trigger button; the actual sharing settings live behind it in
// a modal, keeping the toolbar itself mostly edit/preview.
export function ShareDialog({
  labels,
  initialShareId,
  initialSharingEnabled,
  initialShareExpiresAt,
}: {
  labels: BuilderLabels;
  initialShareId: string | null;
  initialSharingEnabled: boolean;
  // Null on links created before expiry existed — those genuinely never
  // expire, so the dialog must not claim otherwise.
  initialShareExpiresAt: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [shareId, setShareId] = useState(initialShareId);
  const [sharingEnabled, setSharingEnabled] = useState(initialSharingEnabled);
  const [shareExpiresAt, setShareExpiresAt] = useState(initialShareExpiresAt);
  const [copied, setCopied] = useState(false);
  const [rotated, setRotated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const origin = useSyncExternalStore(subscribeToNothing, getOrigin, getServerOrigin);
  const resumeId = useResumeId();
  const updatedAtRef = useResumeUpdatedAtRef();

  // One handler for both calls: they return the same shape, and the only
  // difference is which server action produced it.
  function apply(run: () => Promise<Awaited<ReturnType<typeof setSharingAction>>>) {
    startTransition(async () => {
      const result = await run();
      if (result.error) {
        setError(result.error);
        return;
      }
      setError(null);
      setSharingEnabled(result.sharingEnabled);
      setShareId(result.shareId);
      setShareExpiresAt(result.shareExpiresAt ?? null);
      if (updatedAtRef && result.updatedAt) {
        updatedAtRef.current = result.updatedAt;
      }
    });
  }

  function rotate() {
    setCopied(false);
    apply(async () => {
      const result = await rotateShareLinkAction(resumeId);
      if (!result.error) {
        setRotated(true);
        setTimeout(() => setRotated(false), 3000);
      }
      return result;
    });
  }

  function toggle() {
    const next = !sharingEnabled;
    setRotated(false);
    apply(() => setSharingAction(next, resumeId));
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

  // The switch alone can't communicate on/off, so the label stays visible
  // as a sibling rather than folding into the switch.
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
          {/* Switch, not Toggle. Until the base-maia preset was applied,
              ui/toggle.tsx was itself a Switch (SwitchPrimitive.Root +
              Thumb, role="switch", checked/onCheckedChange) — the preset
              overwrote that filename with the registry's real Toggle, a
              pressed *button*. "Sharing on/off" is a setting, so role
              switch is the correct semantic, and this is the component that
              provides it. */}
          <Field orientation="horizontal">
            <Switch
              checked={sharingEnabled}
              onCheckedChange={toggle}
              disabled={isPending}
              aria-label={sharingLabel}
            />
            <FieldDescription>{sharingLabel}</FieldDescription>
          </Field>
          {shareUrl && (
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted px-3 py-2">
              <p className="t-caption min-w-0 flex-1 truncate text-muted-foreground">{shareUrl}</p>
              <Button type="button" variant="ghost" size="sm" onClick={copyLink}>
                {copied ? labels.copied : labels.copyLink}
              </Button>
            </div>
          )}
          {shareUrl && (
            <div className="flex items-center justify-between gap-2">
              {/* A legacy link carries no expiry and never gets one until
                  it is rotated or sharing is re-enabled, so promising one
                  here would be wrong. */}
              <p className="t-caption text-muted-foreground">
                {shareExpiresAt ? labels.shareExpiresHint : ""}
              </p>
              {/* Revokes this one link without revoking sharing itself —
                  the lever you want when a link has travelled further
                  than intended. */}
              <Button type="button" variant="ghost" size="sm" onClick={rotate} disabled={isPending}>
                {rotated ? labels.shareNewLinkCreated : labels.shareNewLink}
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
