"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { recordDeletedEntryAction, saveEducationAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { CharacterCounter } from "@/components/builder/character-counter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import {
  SOFT_TEXT_LIMIT,
  defaultEducationEntry,
  educationSchema,
  type EducationEntryInput,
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
  const {
    register,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
    mode: "onTouched",
  });

  const { fields, append, remove, move } = useFieldArray({ control, name: "items" });

  // useWatch, not the watch() method returned from useForm — watch() doesn't
  // reliably trigger re-renders in a production build once useFieldArray is
  // also in play (confirmed via real E2E testing against a production
  // build: register()-bound field edits landed in RHF's internal state, but
  // never propagated to this component's re-render, so the live preview
  // silently kept showing stale/default data indefinitely).
  const items = useWatch({ control, name: "items" });
  const status = useAutosave(items, saveEducationAction);

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("education", entry);
  });

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  return (
    <div className="flex flex-col gap-6">
      {fields.map((field, index) => {
        if (pendingIds.has(field.id)) {
          return (
            <Card key={field.id}>
              <CardContent className="flex flex-row items-center justify-between">
                <span className="text-sm text-muted-foreground">Education entry removed.</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => undo(field.id)}>
                  Undo
                </Button>
              </CardContent>
            </Card>
          );
        }

        return (
          <Card key={field.id}>
            <CardContent className="flex flex-col gap-3">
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
                    onClick={() => requestRemove(field.id)}
                    aria-label="Remove education entry"
                  >
                    ✕
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`education-${index}-school`}>School</Label>
                  <Input id={`education-${index}-school`} {...register(`items.${index}.school`)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`education-${index}-degree`}>Degree</Label>
                  <Input id={`education-${index}-degree`} {...register(`items.${index}.degree`)} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`education-${index}-field`}>Field of study</Label>
                  <Input id={`education-${index}-field`} {...register(`items.${index}.field`)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`education-${index}-start`}>Start</Label>
                  <Input
                    id={`education-${index}-start`}
                    type="month"
                    {...register(`items.${index}.startDate`)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`education-${index}-end`}>End</Label>
                  <Input
                    id={`education-${index}-end`}
                    type="month"
                    disabled={items[index]?.current}
                    aria-invalid={!!errors.items?.[index]?.endDate}
                    {...register(`items.${index}.endDate`)}
                  />
                  {errors.items?.[index]?.endDate && (
                    <p className="text-xs text-destructive">
                      {errors.items[index]?.endDate?.message}
                    </p>
                  )}
                </div>
              </div>
              <Controller
                control={control}
                name={`items.${index}.current`}
                render={({ field: currentField }) => (
                  <Label className="gap-2 text-sm font-normal">
                    <Checkbox
                      checked={currentField.value}
                      onCheckedChange={currentField.onChange}
                    />
                    Currently studying here
                  </Label>
                )}
              />
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`education-${index}-description`}>Description</Label>
                <Textarea
                  id={`education-${index}-description`}
                  rows={3}
                  {...register(`items.${index}.description`)}
                />
                <CharacterCounter value={items[index]?.description ?? ""} max={SOFT_TEXT_LIMIT} />
              </div>
            </CardContent>
          </Card>
        );
      })}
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
