"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { memo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { saveLanguagesAction, saveLanguagesShowLevelAction } from "@/app/actions/resume";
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
  const t = useUiText("Builder.languages");
  const f = useUiText("Builder.form");
  const [draft, setDraft] = useState("");
  const { control } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
  });

  const { fields, append, update, items, pendingIds, requestRemove, undo } = useEntryList({
    control,
    section: "languages",
    save: saveLanguagesAction,
    onValuesChange,
  });
  const resumeId = useResumeId();
  const updatedAtRef = useResumeUpdatedAtRef();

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
        {t("showLevel")}
      </Label>
      <div className="flex flex-col gap-2">
        {fields.map((field, index) => {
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
              addLanguage();
            }
          }}
          placeholder={t("placeholder")}
          className="flex-1"
        />
        <Button type="button" variant="outline" onClick={addLanguage}>
          {f("add")}
        </Button>
      </div>
    </div>
  );
});
