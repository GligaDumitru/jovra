"use client";

import { useEffect, useRef, useState } from "react";

import { toast } from "@/components/ui/toast";

import { useUiText } from "@/lib/i18n/ui-text-context";
import { applyUpdatedAt, useResumeUpdatedAtRef } from "./resume-updated-at-context";

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY_MS = 800;

// A distinct toast from AUTOSAVE_TOAST_ID below — a stale-write warning
// can legitimately sit alongside a "Saved" toast rather than replace it.
const STALE_WRITE_TOAST_ID = "resume-stale-write";

// One well-known id, shared by every useAutosave call site on the page —
// adding a toast with an id that already exists updates it in place
// (Base UI's own behavior) instead of stacking a new toast per section.
const AUTOSAVE_TOAST_ID = "autosave";

// Debounces `value` and calls `save` after it settles. Skips the very
// first render (initial hydration, not a user edit) and compares by
// JSON content rather than reference, since callers often pass a fresh
// array/object each render.
export function useAutosave<T>(
  value: T,
  save: (
    value: T,
    expectedUpdatedAt?: string,
  ) => Promise<{ error?: string; updatedAt?: string; conflict?: boolean } | undefined>,
): AutosaveStatus {
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  // Read through a ref inside the effect, so the toast text never becomes a
  // dependency that could start a save on its own.
  const text = useUiText("Builder.autosave");
  const textRef = useRef(text);
  useEffect(() => {
    textRef.current = text;
  }, [text]);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save);
  const updatedAtRef = useResumeUpdatedAtRef();
  const serialized = JSON.stringify(value);
  // Captured at first render, not first effect flush — if an edit lands
  // fast enough that React coalesces the mount and edit renders before
  // paint, a boolean "has the effect run yet" ref would wrongly treat
  // that edit as the initial value and skip saving it (a real data-loss
  // bug this hit once already). Renders are always synchronous with
  // mount, so snapshotting here is immune to that race.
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
    // timeout: 0 until the real result is known, so it can't disappear
    // on a slow connection before the outcome is settled.
    toast.add({
      id: AUTOSAVE_TOAST_ID,
      type: "loading",
      title: textRef.current("saving"),
      timeout: 0,
    });
    timeoutRef.current = setTimeout(async () => {
      const result = await saveRef.current(value, updatedAtRef?.current ?? undefined);
      if (result?.error) {
        setStatus("error");
        // Deliberately doesn't auto-dismiss like a success does — a
        // silently-vanishing error made a real bug hard to diagnose before.
        // The action's message says why (already in the caller's language),
        // so it is shown as is: a size cap refusal never succeeds on retry.
        toast.add({
          id: AUTOSAVE_TOAST_ID,
          type: "error",
          title: textRef.current("failed"),
          description: result.error,
          timeout: 0,
        });
        return;
      }

      setStatus("saved");
      // The auto-dismiss clock starts here, once the outcome is actually
      // known, so it never claims "Saved" before that's true.
      toast.add({
        id: AUTOSAVE_TOAST_ID,
        type: "success",
        title: textRef.current("saved"),
        timeout: 1500,
      });

      // The write above always succeeded (advisory-only) — this just
      // warns the user their view may be missing a change made
      // elsewhere in the meantime.
      if (result?.conflict) {
        toast.add({
          id: STALE_WRITE_TOAST_ID,
          type: "warning",
          title: textRef.current("conflictTitle"),
          description: textRef.current("conflictDescription"),
          timeout: 0,
        });
      }
      applyUpdatedAt(updatedAtRef, result?.updatedAt);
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
