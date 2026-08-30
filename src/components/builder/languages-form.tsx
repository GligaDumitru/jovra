"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { recordDeletedEntryAction, saveLanguagesAction } from "@/app/actions/resume";
import { ProficiencyDots } from "@/components/builder/proficiency-dots";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import { type LanguageEntryInput, languagesSchema } from "@/lib/validations/resume";

// Near-identical to SkillsForm (Epic 14 — Essential template's Languages
// sidebar section, same optional proficiency-level shape as Skills) — a
// deliberate near-copy rather than a shared generic component, since the
// two are independently-persisted sections (separate Server Action,
// separate autosave, separate undo-tombstone bucket) that only happen to
// share the same pill+dots UI shape today.
const formSchema = z.object({ items: languagesSchema });
type FormValues = z.infer<typeof formSchema>;

export function LanguagesForm({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: LanguageEntryInput[];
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
  useAutosave(items, (value) => saveLanguagesAction(value, resumeId));

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("languages", entry, undefined, resumeId);
  });

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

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
      <div className="flex flex-wrap gap-2">
        {fields.map((field, index) => {
          const value = items?.[index] ?? field;
          return pendingIds.has(field.id) ? (
            <span
              key={field.id}
              className="flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1 text-sm text-muted-foreground"
            >
              Removed
              <button
                type="button"
                onClick={() => undo(field.id)}
                className="font-medium text-foreground hover:underline"
              >
                Undo
              </button>
            </span>
          ) : (
            <span
              key={field.id}
              className="flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-sm"
            >
              {value.name}
              <ProficiencyDots
                level={value.level}
                onChange={(level) => update(index, { ...value, level })}
              />
              <button
                type="button"
                onClick={() => requestRemove(field.id)}
                aria-label={`Remove ${value.name}`}
                className="text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </span>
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
}
