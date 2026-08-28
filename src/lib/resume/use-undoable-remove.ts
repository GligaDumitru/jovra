import { useEffect, useRef, useState } from "react";

const UNDO_WINDOW_MS = 5000;

// Deletion in a resume builder is written under time/emotional pressure and
// is easy to misclick — a brief undo window before the entry is actually
// removed from the field array turns a misclick from "re-type several
// bullet points" into a non-event. Tracked by field.id (not index), since
// index shifts as other entries are added/removed/reordered while this one
// is still pending.
export function useUndoableRemove<T extends { id: string }>(
  fields: T[],
  remove: (index: number) => void,
) {
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // Mirrors the latest fields prop so the timeout callback below always
  // resolves the current index instead of one captured at request time.
  const fieldsRef = useRef(fields);
  useEffect(() => {
    fieldsRef.current = fields;
  });

  function requestRemove(id: string) {
    setPendingIds((current) => new Set(current).add(id));
    const timer = setTimeout(() => {
      timers.current.delete(id);
      setPendingIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      const index = fieldsRef.current.findIndex((field) => field.id === id);
      if (index !== -1) {
        remove(index);
      }
    }, UNDO_WINDOW_MS);
    timers.current.set(id, timer);
  }

  function undo(id: string) {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
    }
    timers.current.delete(id);
    setPendingIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }

  return { pendingIds, requestRemove, undo };
}
