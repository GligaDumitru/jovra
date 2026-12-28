import { useEffect, useRef, useState } from "react";

const UNDO_WINDOW_MS = 5000;

// A brief undo window before an entry is actually removed turns a
// misclick into a non-event. Tracked by field.id (not index), since
// index shifts as other entries are added/removed/reordered.
//
// `onExpire` (optional) fires as the window elapses — the hook into a
// durable, server-recoverable soft-delete that outlives this
// client-side undo window.
//
// `liveValues` (optional, required if `onExpire` is passed) must be the
// live-tracked values for the field array (e.g. useWatch), NOT
// useFieldArray's own `fields` — those only carry each entry's shape at
// append() time, not keystrokes typed after. Passing `fields` here
// would tombstone stale content instead of what the user actually typed.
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

  // A form that goes away (collapsed, reloaded with newer content, page
  // hidden) takes its open undo windows with it: the entry stays, and
  // nothing is recorded as deleted (spec 0014, AC-4).
  useEffect(() => {
    const open = timers.current;
    return () => {
      open.forEach((timer) => clearTimeout(timer));
      open.clear();
      setPendingIds(new Set());
    };
  }, []);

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
