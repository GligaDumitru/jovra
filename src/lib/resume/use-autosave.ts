"use client";

import { useEffect, useRef, useState } from "react";

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY_MS = 800;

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
  const isFirstRun = useRef(true);
  const saveRef = useRef(save);
  const serialized = JSON.stringify(value);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  useEffect(() => {
    if (isFirstRun.current) {
      isFirstRun.current = false;
      return;
    }

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    setStatus("saving");
    timeoutRef.current = setTimeout(async () => {
      const result = await saveRef.current(value);
      setStatus(result?.error ? "error" : "saved");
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
