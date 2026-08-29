"use client";

import { useEffect, useRef, useState } from "react";

import { toast } from "@/components/ui/toast";

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY_MS = 800;

// One well-known id, shared by every useAutosave call site on the page
// (Personal Details, Links, Employment, Education, Skills, section order,
// custom sections, cover letter) — adding a toast with an id that already
// exists updates it in place and refreshes its timer (Base UI's own
// behavior), rather than stacking a new toast per section. That's what
// makes this "one saving spot" instead of eight independent-but-identical
// ones: editing two sections within the same debounce window still shows
// exactly one toast, refreshed, not two.
const AUTOSAVE_TOAST_ID = "autosave";

// Debounces `value` and calls `save` after it settles. Skips the very first
// render (that's just the initial hydration, not a user edit) and compares
// by JSON content rather than reference, since callers often pass a freshly
// built array/object each render.
export function useAutosave<T>(
  value: T,
  save: (value: T) => Promise<{ error?: string } | undefined>,
): AutosaveStatus {
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save);
  const serialized = JSON.stringify(value);
  // Captured during this component instance's very first render call, not
  // its first effect flush — those aren't the same moment. If a user (or a
  // fast automated test) edits the field quickly enough that React
  // coalesces the mount render and the edit's render before the browser's
  // first paint, the effect only ever fires once, already reflecting the
  // edited value — a boolean "has the effect run yet" ref would then wrongly
  // treat that real edit as the initial hydration value and skip saving it
  // entirely (a genuine data-loss bug this project got burned by once
  // already; see resolvePersonalDetails()'s comment for the sibling
  // incident). Comparing against the value snapshotted at first render is
  // immune to that race: renders are always synchronous with mount, only
  // effects can lag behind it.
  const initialSerializedRef = useRef(serialized);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  useEffect(() => {
    if (serialized === initialSerializedRef.current) {
      return;
    }

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    setStatus("saving");
    // Shown the instant a change is detected (matching today's existing
    // "Saving…" timing, just consolidated into one toast instead of eight
    // inline labels) — timeout: 0 until the real result is known, so it
    // can't disappear on a slow connection before the outcome is settled.
    toast.add({ id: AUTOSAVE_TOAST_ID, type: "loading", title: "Saving…", timeout: 0 });
    timeoutRef.current = setTimeout(async () => {
      const result = await saveRef.current(value);
      if (result?.error) {
        setStatus("error");
        // Deliberately doesn't auto-dismiss like a success does — matches
        // the pre-toast behavior (the old inline label stayed until the
        // next edit) and this project's own prior incident where a
        // silently-vanishing error made a real bug hard to diagnose.
        toast.add({
          id: AUTOSAVE_TOAST_ID,
          type: "error",
          title: "Couldn't save",
          description: "Retrying on your next change.",
          timeout: 0,
        });
      } else {
        setStatus("saved");
        // The 1–2s auto-dismiss clock starts here, once the outcome is
        // actually known — not the instant the change was made — so it
        // never claims "Saved" before that's genuinely true.
        toast.add({ id: AUTOSAVE_TOAST_ID, type: "success", title: "Saved", timeout: 1500 });
      }
    }, AUTOSAVE_DELAY_MS);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);

  return status;
}
