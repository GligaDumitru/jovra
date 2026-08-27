"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";

import { fieldClass, textareaClass } from "@/components/builder/field-styles";
import { Button } from "@/components/ui/button";
import {
  type CustomSectionInput,
  customSectionSchema,
  defaultCustomSectionItem,
} from "@/lib/validations/resume";

// One custom section (title + its items). Kept independent of the other
// custom sections so each can be its own draggable block in the section
// order — the full customSections array is assembled and autosaved by the
// parent (BuilderShell), since that's the shape the DB field expects.
export function CustomSectionEditor({
  value,
  onValuesChange,
  onRemove,
}: {
  value: CustomSectionInput;
  onValuesChange: (value: CustomSectionInput) => void;
  onRemove: () => void;
}) {
  const { register, watch, control } = useForm<CustomSectionInput>({
    resolver: zodResolver(customSectionSchema),
    defaultValues: value,
    mode: "onTouched",
  });

  const { fields, append, remove, move } = useFieldArray({ control, name: "items" });

  const watched = watch();

  useEffect(() => {
    onValuesChange(watched);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(watched)]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <input
          placeholder="Section title (e.g. Certifications)"
          {...register("title")}
          className={`${fieldClass} flex-1`}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onRemove}
          aria-label="Remove section"
        >
          ✕
        </Button>
      </div>
      <div className="flex flex-col gap-3 pl-4">
        {fields.map((field, index) => (
          <div key={field.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Item {index + 1}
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
                  aria-label="Remove item"
                >
                  ✕
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Heading"
                {...register(`items.${index}.heading`)}
                className={fieldClass}
              />
              <input
                placeholder="Subheading"
                {...register(`items.${index}.subheading`)}
                className={fieldClass}
              />
            </div>
            <input
              placeholder="Date range (e.g. 2022 – 2023)"
              {...register(`items.${index}.dateRange`)}
              className={fieldClass}
            />
            <textarea
              rows={2}
              placeholder="Description"
              {...register(`items.${index}.description`)}
              className={textareaClass}
            />
          </div>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => append({ id: crypto.randomUUID(), ...defaultCustomSectionItem })}
        >
          Add item
        </Button>
      </div>
    </div>
  );
}
