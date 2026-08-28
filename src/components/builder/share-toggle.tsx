"use client";

import { useState, useTransition } from "react";

import { setSharingAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";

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

  function toggle() {
    const next = !sharingEnabled;
    startTransition(async () => {
      const result = await setSharingAction(next);
      if (result.error) {
        setError(result.error);
        return;
      }
      setError(null);
      setSharingEnabled(result.sharingEnabled);
      setShareId(result.shareId);
    });
  }

  const shareUrl =
    sharingEnabled && shareId && typeof window !== "undefined"
      ? `${window.location.origin}/r/${shareId}`
      : null;

  async function copyLink() {
    if (!shareUrl) {
      return;
    }
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={toggle} disabled={isPending}>
          {sharingEnabled ? "Sharing on" : "Sharing off"}
        </Button>
        {shareUrl && (
          <Button type="button" variant="ghost" size="sm" onClick={copyLink}>
            {copied ? "Copied" : "Copy link"}
          </Button>
        )}
      </div>
      {shareUrl && <p className="text-xs text-muted-foreground">{shareUrl}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
