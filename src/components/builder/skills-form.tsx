"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import {
  recordDeletedEntryAction,
  saveSkillsAction,
  saveSkillsShowLevelAction,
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
import { type SkillEntryInput, skillsSchema } from "@/lib/validations/resume";

const formSchema = z.object({ items: skillsSchema });
type FormValues = z.infer<typeof formSchema>;

// resume.io-style redesign (2026-08-30, direct user feedback: the old
// dot-rating UI was five 6px dots, genuinely too small to reliably click).
// Each skill is now its own row (name + a real level dropdown, not pills
// wrapped in a flex row) — a dropdown trigger needs more width than a pill
// comfortably gives it. showLevel is a single section-wide toggle, not
// per-skill, matching the reference product: most people either want
// levels shown for every skill or none at all.
export function SkillsForm({
  defaultValues,
  showLevel,
  onShowLevelChange,
  onValuesChange,
}: {
  defaultValues: SkillEntryInput[];
  showLevel: boolean;
  onShowLevelChange: (value: boolean) => void;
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
  const updatedAtRef = useResumeUpdatedAtRef();
  useAutosave(items, (value, expectedUpdatedAt) =>
    saveSkillsAction(value, resumeId, expectedUpdatedAt),
  );

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("skills", entry, undefined, resumeId);
  });

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  // Same "child calls the direct-save action itself, parent just gets the
  // new value for the live preview" split TemplatePicker's own
  // selectAccentColor already established, not delegated up to
  // builder-shell.tsx.
  async function handleShowLevelChange(value: boolean) {
    onShowLevelChange(value);
    const result = await saveSkillsShowLevelAction(value, resumeId);
    if (updatedAtRef && result?.updatedAt) {
      updatedAtRef.current = result.updatedAt;
    }
  }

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
      <Label className="t-body gap-2 font-normal">
        <Checkbox checked={showLevel} onCheckedChange={handleShowLevelChange} />
        Show skill level on resume
      </Label>
      <div className="flex flex-col gap-2">
        {fields.map((field, index) => {
          // useFieldArray's own `fields` only reflects each entry's shape at
          // append()/update()-time, not live edits — `items` (useWatch) is
          // the live source of truth for what's actually selected right now.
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
                className="font-medium text-foreground hover:underline"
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
                className="t-body shrink-0 text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Input
          aria-label="Skill"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addSkill();
            }
          }}
          placeholder="e.g. TypeScript…"
          className="flex-1"
        />
        <Button type="button" variant="outline" onClick={addSkill}>
          Add
        </Button>
      </div>
    </div>
  );
}
