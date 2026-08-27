"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { type Control, type UseFormRegister, useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";

import { saveCustomSectionsAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { fieldClass, textareaClass } from "@/components/builder/field-styles";
import { Button } from "@/components/ui/button";
import { useAutosave } from "@/lib/resume/use-autosave";
import {
  type CustomSectionInput,
  customSectionsSchema,
  defaultCustomSectionItem,
} from "@/lib/validations/resume";

const formSchema = z.object({ sections: customSectionsSchema });
type FormValues = z.infer<typeof formSchema>;

function SectionItemsEditor({
  control,
  register,
  sectionIndex,
}: {
  control: Control<FormValues>;
  register: UseFormRegister<FormValues>;
  sectionIndex: number;
}) {
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: `sections.${sectionIndex}.items`,
  });

  return (
    <div className="flex flex-col gap-3 pl-4">
      {fields.map((field, itemIndex) => (
        <div key={field.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Item {itemIndex + 1}
            </span>
            <div className="flex gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={itemIndex === 0}
                onClick={() => move(itemIndex, itemIndex - 1)}
                aria-label="Move up"
              >
                ↑
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={itemIndex === fields.length - 1}
                onClick={() => move(itemIndex, itemIndex + 1)}
                aria-label="Move down"
              >
                ↓
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => remove(itemIndex)}
                aria-label="Remove"
              >
                ✕
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="Heading"
              {...register(`sections.${sectionIndex}.items.${itemIndex}.heading`)}
              className={fieldClass}
            />
            <input
              placeholder="Subheading"
              {...register(`sections.${sectionIndex}.items.${itemIndex}.subheading`)}
              className={fieldClass}
            />
          </div>
          <input
            placeholder="Date range (e.g. 2022 – 2023)"
            {...register(`sections.${sectionIndex}.items.${itemIndex}.dateRange`)}
            className={fieldClass}
          />
          <textarea
            rows={2}
            placeholder="Description"
            {...register(`sections.${sectionIndex}.items.${itemIndex}.description`)}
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
  );
}

export function CustomSectionsForm({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: CustomSectionInput[];
  onValuesChange: (value: CustomSectionInput[]) => void;
}) {
  const { register, watch, control } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { sections: defaultValues },
    mode: "onTouched",
  });

  const { fields, append, remove } = useFieldArray({ control, name: "sections" });

  const sections = watch("sections");
  const status = useAutosave(sections, saveCustomSectionsAction);

  useEffect(() => {
    onValuesChange(sections);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(sections)]);

  return (
    <div className="flex flex-col gap-6">
      {fields.map((field, sectionIndex) => (
        <div key={field.id} className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <div className="flex items-center justify-between gap-3">
            <input
              placeholder="Section title (e.g. Certifications)"
              {...register(`sections.${sectionIndex}.title`)}
              className={`${fieldClass} flex-1`}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => remove(sectionIndex)}
              aria-label="Remove section"
            >
              ✕
            </Button>
          </div>
          <SectionItemsEditor control={control} register={register} sectionIndex={sectionIndex} />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => append({ id: crypto.randomUUID(), title: "", items: [] })}
      >
        Add section
      </Button>
      <AutosaveStatusLabel status={status} />
    </div>
  );
}
