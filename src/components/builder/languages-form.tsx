"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { memo, useEffect, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import {
  recordDeletedEntryAction,
  saveLanguagesAction,
  saveLanguagesShowLevelAction,
} from "@/app/actions/resume";
import { ProficiencyLevelSelect } from "@/components/builder/proficiency-level-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useResumeUpdatedAtRef } from "@/lib/resume/resume-updated-at-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import { type LanguageEntryInput, languagesSchema } from "@/lib/validations/resume";

// Near-identical to SkillsForm (Epic 14 — Essential template's Languages
// sidebar section, same optional proficiency-level shape as Skills) — a
// deliberate near-copy rather than a shared generic component, since the
// two are independently-persisted sections (separate Server Action,
// separate autosave, separate undo-tombstone bucket) that only happen to
// share the same row+dropdown UI shape.
const formSchema = z.object({ items: languagesSchema });
type FormValues = z.infer<typeof formSchema>;

// Memoised so a keystroke in another section skips this one (spec 0010, AC-11).
export const LanguagesForm = memo(function LanguagesForm({
  defaultValues,
  showLevel,
  onShowLevelChange,
  onValuesChange,
}: {
  defaultValues: LanguageEntryInput[];
  showLevel: boolean;
  onShowLevelChange: (value: boolean) => void;
  onValuesChange: (value: LanguageEntryInput[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const { control } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
  });

  const { fields, append, remove, update } = useFieldArray({ control, name: "items" });

  const items = useWatch({ control, name: "items" });
  const resumeId = useResumeId();
  const updatedAtRef = useResumeUpdatedAtRef();
  useAutosave(items, (value, expectedUpdatedAt) =>
    saveLanguagesAction(value, resumeId, expectedUpdatedAt),
  );

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("languages", entry, undefined, resumeId);
  });

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  async function handleShowLevelChange(value: boolean) {
    onShowLevelChange(value);
    const result = await saveLanguagesShowLevelAction(value, resumeId);
    if (updatedAtRef && result?.updatedAt) {
      updatedAtRef.current = result.updatedAt;
    }
  }

  function addLanguage() {
    const name = draft.trim();
    if (!name) {
      return;
    }
    const isDuplicate = fields.some((field) => field.name.toLowerCase() === name.toLowerCase());
    if (!isDuplicate) {
      append({ id: crypto.randomUUID(), name, level: null });
    }
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-4">
      <Label className="t-body gap-2 font-normal">
        <Checkbox checked={showLevel} onCheckedChange={handleShowLevelChange} />
        Show language level on resume
      </Label>
      <div className="flex flex-col gap-2">
        {fields.map((field, index) => {
          const value = items?.[index] ?? field;
          return pendingIds.has(field.id) ? (
            <div
              key={field.id}
              className="t-body flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-muted-foreground"
            >
              Removed
              <button
                type="button"
                onClick={() => undo(field.id)}
                className="cursor-pointer rounded font-medium text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                Undo
              </button>
            </div>
          ) : (
            <div
              key={field.id}
              className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2"
            >
              <span className="t-body min-w-0 flex-1 truncate font-medium">{value.name}</span>
              {showLevel && (
                <ProficiencyLevelSelect
                  label={value.name}
                  level={value.level}
                  onChange={(level) => update(index, { ...value, level })}
                />
              )}
              <button
                type="button"
                onClick={() => requestRemove(field.id)}
                aria-label={`Remove ${value.name}`}
                className="t-body shrink-0 cursor-pointer rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Input
          aria-label="Language"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addLanguage();
            }
          }}
          placeholder="e.g. Spanish"
          className="flex-1"
        />
        <Button type="button" variant="outline" onClick={addLanguage}>
          Add
        </Button>
      </div>
    </div>
  );
});
