"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { recordDeletedEntryAction, saveSkillsAction } from "@/app/actions/resume";
import { ProficiencyDots } from "@/components/builder/proficiency-dots";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import { type SkillEntryInput, skillsSchema } from "@/lib/validations/resume";

const formSchema = z.object({ items: skillsSchema });
type FormValues = z.infer<typeof formSchema>;

export function SkillsForm({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: SkillEntryInput[];
  onValuesChange: (value: SkillEntryInput[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const { control } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
  });

  const { fields, append, remove, update } = useFieldArray({ control, name: "items" });

  // useWatch, not the watch() method returned from useForm — see the same
  // comment in employment-form.tsx for why.
  const items = useWatch({ control, name: "items" });
  const resumeId = useResumeId();
  useAutosave(items, (value) => saveSkillsAction(value, resumeId));

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("skills", entry, undefined, resumeId);
  });

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  function addSkill() {
    const name = draft.trim();
    if (!name) {
      return;
    }
    // Silent dedup, not a rejected-input error — a user typing "Python"
    // after already having "python" shouldn't see a duplicate-name error
    // message; they should just see it not create a second, careless-looking
    // duplicate row.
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
          // useFieldArray's own `fields` only reflects each entry's shape at
          // append()/update()-time, not live edits — `items` (useWatch) is
          // the live source of truth for what's actually selected right now.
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
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addSkill();
            }
          }}
          placeholder="e.g. TypeScript"
          className="flex-1"
        />
        <Button type="button" variant="outline" onClick={addSkill}>
          Add
        </Button>
      </div>
    </div>
  );
}
