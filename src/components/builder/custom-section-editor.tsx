"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";

import { recordDeletedEntryAction } from "@/app/actions/resume";
import { CharacterCounter } from "@/components/builder/character-counter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import {
  customSectionSchema,
  defaultCustomSectionItem,
  SOFT_TEXT_LIMIT,
  type CustomSectionInput,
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
  const { register, control } = useForm<CustomSectionInput>({
    resolver: zodResolver(customSectionSchema),
    defaultValues: value,
    mode: "onTouched",
  });

  const { fields, append, remove, move } = useFieldArray({ control, name: "items" });

  // useWatch, not the watch() method returned from useForm — see the same
  // comment in employment-form.tsx for why. Cast needed: useWatch with no
  // `name` types its return as DeepPartial (RHF can't statically guarantee
  // completeness), but defaultValues always fully populates it here.
  const watched = useWatch({ control }) as CustomSectionInput;

  const { pendingIds, requestRemove, undo } = useUndoableRemove(
    fields,
    remove,
    watched.items,
    (entry) => {
      void recordDeletedEntryAction("custom", entry, value.id);
    },
  );

  useEffect(() => {
    onValuesChange(watched);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(watched)]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <Input
          placeholder="Section title (e.g. Certifications)"
          {...register("title")}
          className="flex-1"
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
        {fields.map((field, index) => {
          if (pendingIds.has(field.id)) {
            return (
              <Card key={field.id} size="sm">
                <CardContent className="flex flex-row items-center justify-between">
                  <span className="text-xs text-muted-foreground">Item removed.</span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => undo(field.id)}>
                    Undo
                  </Button>
                </CardContent>
              </Card>
            );
          }

          return (
            <Card key={field.id} size="sm">
              <CardContent className="flex flex-col gap-2">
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
                      onClick={() => requestRemove(field.id)}
                      aria-label="Remove item"
                    >
                      ✕
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input placeholder="Heading" {...register(`items.${index}.heading`)} />
                  <Input placeholder="Subheading" {...register(`items.${index}.subheading`)} />
                </div>
                <Input
                  placeholder="Date range (e.g. 2022 – 2023)"
                  {...register(`items.${index}.dateRange`)}
                />
                <Textarea
                  rows={2}
                  placeholder="Description"
                  {...register(`items.${index}.description`)}
                />
                <CharacterCounter
                  value={watched.items?.[index]?.description ?? ""}
                  max={SOFT_TEXT_LIMIT}
                />
              </CardContent>
            </Card>
          );
        })}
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
