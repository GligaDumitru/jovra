"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { rewriteBulletAction } from "@/app/actions/ai";
import { recordDeletedEntryAction, saveEmploymentAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { CharacterCounter } from "@/components/builder/character-counter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getBulletExamples } from "@/lib/resume/phrase-library";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import {
  SOFT_TEXT_LIMIT,
  defaultEmploymentEntry,
  employmentSchema,
  type EmploymentEntryInput,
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
  const {
    register,
    control,
    setValue,
    getValues,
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
  const status = useAutosave(items, saveEmploymentAction);

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("employment", entry);
  });

  const [rewritingIndex, setRewritingIndex] = useState<number | null>(null);
  const [rewriteError, setRewriteError] = useState<{ index: number; message: string } | null>(null);

  // Static phrase library (PRD §3.8/§8.5/§17.8) — distinct from "Rewrite
  // with AI" below, which needs existing text to work with. This targets
  // the blank-field case: insert an example bullet, then edit it. Scoped by
  // this entry's own Title field, since the same job title convention the
  // original resume.io product used. Cycles per-entry (keyed by field.id)
  // through the category's example list on repeated clicks.
  const [exampleIndex, setExampleIndex] = useState<Record<string, number>>({});
  function insertBulletExample(index: number, fieldId: string) {
    const examples = getBulletExamples(getValues(`items.${index}.title`));
    const current = exampleIndex[fieldId] ?? 0;
    const next = current % examples.length;
    setValue(`items.${index}.description`, examples[next], { shouldDirty: true });
    onValuesChange(getValues("items"));
    setExampleIndex((prev) => ({ ...prev, [fieldId]: next + 1 }));
  }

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
      {fields.map((field, index) => {
        if (pendingIds.has(field.id)) {
          return (
            <Card key={field.id}>
              <CardContent className="flex flex-row items-center justify-between">
                <span className="text-sm text-muted-foreground">Position removed.</span>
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
                    onClick={() => requestRemove(field.id)}
                    aria-label="Remove position"
                  >
                    ✕
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`employment-${index}-company`}>Company</Label>
                  <Input
                    id={`employment-${index}-company`}
                    {...register(`items.${index}.company`)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`employment-${index}-title`}>Title</Label>
                  <Input id={`employment-${index}-title`} {...register(`items.${index}.title`)} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`employment-${index}-location`}>Location</Label>
                  <Input
                    id={`employment-${index}-location`}
                    {...register(`items.${index}.location`)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`employment-${index}-start`}>Start</Label>
                  <Input
                    id={`employment-${index}-start`}
                    type="month"
                    {...register(`items.${index}.startDate`)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`employment-${index}-end`}>End</Label>
                  <Input
                    id={`employment-${index}-end`}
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
                    Currently working here
                  </Label>
                )}
              />
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor={`employment-${index}-description`}>Description</Label>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => insertBulletExample(index, field.id)}
                    >
                      Insert example
                    </Button>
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
                </div>
                <Textarea
                  id={`employment-${index}-description`}
                  rows={3}
                  {...register(`items.${index}.description`)}
                />
                <CharacterCounter value={items[index]?.description ?? ""} max={SOFT_TEXT_LIMIT} />
                {rewriteError?.index === index && (
                  <p className="text-xs text-destructive">{rewriteError.message}</p>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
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
