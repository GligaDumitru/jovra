"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";

import { saveEducationAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { fieldClass, textareaClass } from "@/components/builder/field-styles";
import { Button } from "@/components/ui/button";
import { useAutosave } from "@/lib/resume/use-autosave";
import {
  defaultEducationEntry,
  type EducationEntryInput,
  educationSchema,
} from "@/lib/validations/resume";

const formSchema = z.object({ items: educationSchema });
type FormValues = z.infer<typeof formSchema>;

export function EducationForm({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: EducationEntryInput[];
  onValuesChange: (value: EducationEntryInput[]) => void;
}) {
  const { register, watch, control } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
    mode: "onTouched",
  });

  const { fields, append, remove, move } = useFieldArray({ control, name: "items" });

  const items = watch("items");
  const status = useAutosave(items, saveEducationAction);

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  return (
    <div className="flex flex-col gap-6">
      {fields.map((field, index) => (
        <div key={field.id} className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">
              Education {index + 1}
            </span>
            <div className="flex gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
                aria-label="Move up"
              >
                ↑
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={index === fields.length - 1}
                onClick={() => move(index, index + 1)}
                aria-label="Move down"
              >
                ↓
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => remove(index)}
                aria-label="Remove"
              >
                ✕
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">School</label>
              <input {...register(`items.${index}.school`)} className={fieldClass} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Degree</label>
              <input {...register(`items.${index}.degree`)} className={fieldClass} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Field of study</label>
              <input {...register(`items.${index}.field`)} className={fieldClass} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Start</label>
              <input
                type="month"
                {...register(`items.${index}.startDate`)}
                className={fieldClass}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">End</label>
              <input
                type="month"
                {...register(`items.${index}.endDate`)}
                className={fieldClass}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium">Description</label>
            <textarea
              rows={3}
              {...register(`items.${index}.description`)}
              className={textareaClass}
            />
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => append({ id: crypto.randomUUID(), ...defaultEducationEntry })}
      >
        Add education
      </Button>
      <AutosaveStatusLabel status={status} />
    </div>
  );
}
