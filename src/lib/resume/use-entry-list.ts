"use client";

import { useEffect } from "react";
import {
  type ArrayPath,
  type Control,
  type FieldPath,
  type FieldValues,
  useFieldArray,
  useWatch,
} from "react-hook-form";

import { recordDeletedEntryAction } from "@/app/actions/resume";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import type { DeletedEntrySection } from "@/lib/validations/resume";

type EntryForm = FieldValues & { items: { id: string }[] };
type SaveResult = { error?: string; updatedAt?: string; conflict?: boolean } | undefined;

// The list wiring every section form with an `items` field array shares
// (spec 0012, AC-2): the field array, the live values, autosave, the undo
// window with its tombstone, and pushing values up for the live preview.
//
// `save` is left out by the custom section editor, whose parent saves the
// whole custom sections list; it also pushes its own whole value up, so it
// leaves out `onValuesChange` too.
export function useEntryList<TForm extends EntryForm>({
  control,
  section,
  customSectionId,
  save,
  onValuesChange,
}: {
  control: Control<TForm>;
  section: DeletedEntrySection;
  customSectionId?: string;
  save?: (
    value: TForm["items"],
    resumeId: string | undefined,
    expectedUpdatedAt?: string,
  ) => Promise<SaveResult>;
  onValuesChange?: (value: TForm["items"]) => void;
}) {
  const { fields, append, remove, move, update } = useFieldArray<TForm, ArrayPath<TForm>>({
    control,
    name: "items" as ArrayPath<TForm>,
  });

  // useWatch, not useForm's own watch(): watch() doesn't reliably trigger
  // re-renders in a production build once useFieldArray is also in play.
  // Real E2E runs against a production build saw register() bound edits
  // land in RHF's state but never re-render the form, so the live preview
  // silently kept showing stale data.
  const items = useWatch({ control, name: "items" as FieldPath<TForm> }) as TForm["items"];

  const resumeId = useResumeId();
  // Without `save`, autosave watches a constant, so it never fires (and never
  // shows its saving toast); hooks can't be called conditionally.
  useAutosave(save ? items : null, async (value, expectedUpdatedAt) =>
    save && value ? save(value, resumeId, expectedUpdatedAt) : undefined,
  );

  // `fields` only carries each entry's shape at append() time; `items`
  // is what the user actually typed, so the tombstone reads from it.
  const { pendingIds, requestRemove, undo } = useUndoableRemove(
    fields as unknown as TForm["items"],
    remove,
    items,
    (entry) => {
      void recordDeletedEntryAction(section, entry, customSectionId, resumeId);
    },
  );

  const serialized = JSON.stringify(items);
  useEffect(() => {
    onValuesChange?.(items);
    // Keyed on the content, not the array identity, which changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);

  return { fields, append, remove, move, update, items, pendingIds, requestRemove, undo };
}
