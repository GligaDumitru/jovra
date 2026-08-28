import { useEffect, useRef, useState } from "react";

const UNDO_WINDOW_MS = 5000;

// Deletion in a resume builder is written under time/emotional pressure and
// is easy to misclick — a brief undo window before the entry is actually
// removed from the field array turns a misclick from "re-type several
// bullet points" into a non-event. Tracked by field.id (not index), since
// index shifts as other entries are added/removed/reordered while this one
// is still pending.
//
// `onExpire` (optional) fires right as the 5s window actually elapses and
// the entry is about to leave the field array — this is the hook into a
// durable, server-recoverable soft-delete (see recordDeletedEntryAction)
// that outlives this purely-client-side undo window, so closing the tab a
// few seconds after the toast disappears doesn't mean the entry is gone
// forever, only that self-undo is.
//
// `liveValues` (optional, required if `onExpire` is passed) must be the
// live-tracked values for the same field array — e.g. useWatch({control,
// name:"items"}), NOT the `fields` array from useFieldArray itself. Fields
// only carry each entry's shape at append() time; they do not reflect
// keystrokes typed after that (the same RHF gotcha documented at length in
// employment-form.tsx). Passing `fields` here instead would tombstone
// whatever the entry looked like when it was added, not what the user
// actually typed into it before deleting it.
export function useUndoableRemove<T extends { id: string }>(
  fields: T[],
  remove: (index: number) => void,
  liveValues?: T[],
  onExpire?: (entry: T) => void,
) {
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // Mirrors the latest fields prop so the timeout callback below always
  // resolves the current index instead of one captured at request time.
  const fieldsRef = useRef(fields);
  useEffect(() => {
    fieldsRef.current = fields;
  });
  const valuesRef = useRef(liveValues);
  useEffect(() => {
    valuesRef.current = liveValues;
  });
  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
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
        const entry = valuesRef.current?.[index] ?? fieldsRef.current[index];
        onExpireRef.current?.(entry);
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
