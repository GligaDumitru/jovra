"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { memo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { saveSkillsAction, saveSkillsShowLevelAction } from "@/app/actions/resume";
import { ProficiencyLevelSelect } from "@/components/builder/proficiency-level-select";
import { RemovedEntryRow } from "@/components/builder/removed-entry-row";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useResumeUpdatedAtRef } from "@/lib/resume/resume-updated-at-context";
import { useEntryList } from "@/lib/resume/use-entry-list";
import { type SkillEntryInput, skillsSchema } from "@/lib/validations/resume";

const formSchema = z.object({ items: skillsSchema });
type FormValues = z.infer<typeof formSchema>;

// Each skill is its own row (name + a level dropdown), not pills in a flex
// row — a dropdown trigger needs more width than a pill gives it. showLevel
// is a single section-wide toggle, not per-skill.
// Memoised so a keystroke in another section skips this one (spec 0010, AC-11).
export const SkillsForm = memo(function SkillsForm({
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
  const t = useUiText("Builder.skills");
  const f = useUiText("Builder.form");
  const [draft, setDraft] = useState("");
  const { control } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
  });

  const { fields, append, update, items, pendingIds, requestRemove, undo } = useEntryList({
    control,
    section: "skills",
    save: saveSkillsAction,
    onValuesChange,
  });
  const resumeId = useResumeId();
  const updatedAtRef = useResumeUpdatedAtRef();

  // Calls the direct-save action itself; parent just gets the new value
  // for the live preview.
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
    // Silent dedup, not a rejected-input error — typing "Python" after
    // already having "python" should just not create a second row.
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
        {t("showLevel")}
      </Label>
      <div className="flex flex-col gap-2">
        {fields.map((field, index) => {
          // `fields` only reflects shape at append()/update()-time; `items`
          // (useWatch) is the live source of truth.
          const value = items?.[index] ?? field;
          return pendingIds.has(field.id) ? (
            <RemovedEntryRow
              key={field.id}
              label={f("removed")}
              variant="chip"
              onUndo={() => undo(field.id)}
            />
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
                aria-label={f("removeNamed", { name: value.name })}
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
          aria-label={t("input")}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addSkill();
            }
          }}
          placeholder={t("placeholder")}
          className="flex-1"
        />
        <Button type="button" variant="outline" onClick={addSkill}>
          {f("add")}
        </Button>
      </div>
    </div>
  );
});
