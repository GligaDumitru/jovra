"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";

import { rewriteBulletAction } from "@/app/actions/ai";
import { saveEmploymentAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { fieldClass, textareaClass } from "@/components/builder/field-styles";
import { Button } from "@/components/ui/button";
import { useAutosave } from "@/lib/resume/use-autosave";
import {
  defaultEmploymentEntry,
  type EmploymentEntryInput,
  employmentSchema,
} from "@/lib/validations/resume";

const formSchema = z.object({ items: employmentSchema });
type FormValues = z.infer<typeof formSchema>;

export function EmploymentForm({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: EmploymentEntryInput[];
  onValuesChange: (value: EmploymentEntryInput[]) => void;
}) {
  const { register, watch, control, setValue, getValues } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
    mode: "onTouched",
  });

  const { fields, append, remove, move } = useFieldArray({ control, name: "items" });

  const items = watch("items");
  const status = useAutosave(items, saveEmploymentAction);

  const [rewritingIndex, setRewritingIndex] = useState<number | null>(null);
  const [rewriteError, setRewriteError] = useState<{ index: number; message: string } | null>(
    null,
  );

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  async function handleRewrite(index: number) {
    setRewriteError(null);
    setRewritingIndex(index);
    const result = await rewriteBulletAction(getValues(`items.${index}.description`));
    setRewritingIndex(null);
    if (result.error) {
      setRewriteError({ index, message: result.error });
      return;
    }
    if (result.data) {
      setValue(`items.${index}.description`, result.data, { shouldDirty: true });
      onValuesChange(getValues("items"));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {fields.map((field, index) => (
        <div key={field.id} className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">
              Position {index + 1}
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
              <label className="text-sm font-medium">Company</label>
              <input {...register(`items.${index}.company`)} className={fieldClass} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Title</label>
              <input {...register(`items.${index}.title`)} className={fieldClass} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">Location</label>
              <input {...register(`items.${index}.location`)} className={fieldClass} />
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
                disabled={watch(`items.${index}.current`)}
                {...register(`items.${index}.endDate`)}
                className={fieldClass}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" {...register(`items.${index}.current`)} />
            Currently working here
          </label>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">Description</label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={rewritingIndex === index}
                onClick={() => handleRewrite(index)}
              >
                {rewritingIndex === index ? "Rewriting…" : "Rewrite with AI"}
              </Button>
            </div>
            <textarea
              rows={3}
              {...register(`items.${index}.description`)}
              className={textareaClass}
            />
            {rewriteError?.index === index && (
              <p className="text-xs text-destructive">{rewriteError.message}</p>
            )}
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => append({ id: crypto.randomUUID(), ...defaultEmploymentEntry })}
      >
        Add position
      </Button>
      <AutosaveStatusLabel status={status} />
    </div>
  );
}
