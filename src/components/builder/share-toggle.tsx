"use client";

import { useState, useSyncExternalStore, useTransition } from "react";

import { setSharingAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { useResumeId } from "@/lib/resume/resume-id-context";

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

export function ShareToggle({
  initialShareId,
  initialSharingEnabled,
}: {
  initialShareId: string | null;
  initialSharingEnabled: boolean;
}) {
  const [shareId, setShareId] = useState(initialShareId);
  const [sharingEnabled, setSharingEnabled] = useState(initialSharingEnabled);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const origin = useSyncExternalStore(subscribeToNothing, getOrigin, getServerOrigin);
  const resumeId = useResumeId();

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

  // Resume Builder restyle (docs/restyle-backlog.md, Epic 4's Toggle
  // primitive) — the switch alone (a knob with no text) can't communicate
  // "on"/"off" by itself, so the "Sharing on"/"Sharing off" copy stays as
  // a visible sibling label rather than folding into the switch, with a
  // matching aria-label on the switch itself for screen readers.
  const sharingLabel = sharingEnabled ? "Sharing on" : "Sharing off";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <Toggle
          checked={sharingEnabled}
          onCheckedChange={toggle}
          disabled={isPending}
          aria-label={sharingLabel}
        />
        <span className="t-body text-muted-foreground">{sharingLabel}</span>
        {shareUrl && (
          <Button type="button" variant="ghost" size="sm" onClick={copyLink}>
            {copied ? "Copied" : "Copy link"}
          </Button>
        )}
      </div>
      {shareUrl && <p className="t-caption text-muted-foreground">{shareUrl}</p>}
      {error && (
        <p role="alert" aria-live="polite" className="t-caption text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
