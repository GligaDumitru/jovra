"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { saveSkillsAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAutosave } from "@/lib/resume/use-autosave";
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

  const { fields, append, remove } = useFieldArray({ control, name: "items" });

  // useWatch, not the watch() method returned from useForm — see the same
  // comment in employment-form.tsx for why.
  const items = useWatch({ control, name: "items" });
  const status = useAutosave(items, saveSkillsAction);

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  function addSkill() {
    const name = draft.trim();
    if (!name) {
      return;
    }
    append({ id: crypto.randomUUID(), name });
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {fields.map((field, index) => (
          <span
            key={field.id}
            className="flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-sm"
          >
            {field.name}
            <button
              type="button"
              onClick={() => remove(index)}
              aria-label={`Remove ${field.name}`}
              className="text-muted-foreground hover:text-foreground"
            >
              ✕
            </button>
          </span>
        ))}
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
      <AutosaveStatusLabel status={status} />
    </div>
  );
}
