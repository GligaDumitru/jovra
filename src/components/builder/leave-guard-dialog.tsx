"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { registerLeaveGuard } from "@/lib/leave-guard";

// The link a click is about to follow off this page, or null. A click that
// opens a new tab, a download, and a link that stays on this path (a hash,
// `?tab=`) do not leave.
function leavingUrl(event: MouseEvent): URL | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link?.href || link.hasAttribute("download") || (link.target && link.target !== "_self")) {
    return null;
  }
  const url = new URL(link.href);
  if (!/^https?:$/.test(url.protocol)) {
    return null;
  }
  const samePage =
    url.origin === window.location.origin && url.pathname === window.location.pathname;
  return samePage ? null : url;
}

// While `active` (a conflict is open), asks before the page is left: the
// browser's own warning for a close or reload, this dialog for a link or a
// `confirmLeave` control (spec 0014, AC-8).
export function LeaveGuardDialog({ active }: { active: boolean }) {
  const t = useUiText("Builder.conflict");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [leave, setLeave] = useState<{ run: () => void } | null>(null);

  useEffect(() => {
    if (!active) {
      return;
    }
    // Set once the person chose to leave, so a full page load on the way
    // out (sign out) does not ask a second time.
    let leaving = false;

    const ask = (proceed: () => void) => {
      leaving = false;
      setLeave({
        run: () => {
          leaving = true;
          proceed();
        },
      });
      setOpen(true);
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!leaving) {
        event.preventDefault();
      }
    };
    // Capture phase, so it runs before next/link's own handler.
    const onClick = (event: MouseEvent) => {
      // Still here after choosing to leave (create resume failed, say).
      leaving = false;
      const url = leavingUrl(event);
      if (!url) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      ask(() => {
        if (url.origin === window.location.origin) {
          router.push(url.pathname + url.search + url.hash);
        } else {
          window.location.assign(url);
        }
      });
    };

    const unregister = registerLeaveGuard(ask);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      unregister();
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active, router]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("leaveTitle")}</DialogTitle>
          <DialogDescription>{t("leaveDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            {t("stay")}
          </Button>
          <Button
            type="button"
            onClick={() => {
              setOpen(false);
              leave?.run();
            }}
          >
            {t("leave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
