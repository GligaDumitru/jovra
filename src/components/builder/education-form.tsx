"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { zodResolver } from "@hookform/resolvers/zod";
import { memo, useEffect, useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { recordDeletedEntryAction, saveEducationAction } from "@/app/actions/resume";
import { CharacterCounter } from "@/components/builder/character-counter";
import { DescriptionField } from "@/components/builder/description-field";
import { FieldLabel } from "@/components/builder/field-label";
import { SortableBlock } from "@/components/builder/sortable-block";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import { htmlToPlainText } from "@/lib/rich-text";
import {
  SOFT_TEXT_LIMIT,
  defaultEducationEntry,
  educationSchema,
  type EducationEntryInput,
} from "@/lib/validations/resume";

const formSchema = z.object({ items: educationSchema });
type FormValues = z.infer<typeof formSchema>;

function dateRange(start: string, end: string, current: boolean) {
  if (!start && !end && !current) {
    return "";
  }
  return `${start || "?"} – ${current ? "Present" : end || "?"}`;
}

// Collapsed-row summary (Epic 17b) — same pattern as employment-form.tsx.
function summarizeEducation(entry: EducationEntryInput) {
  const heading = [entry.degree, entry.school].filter(Boolean).join(" at ") || "New education";
  const range = dateRange(entry.startDate, entry.endDate, entry.current);
  return range ? `${heading} · ${range}` : heading;
}

// Memoised so a keystroke in another section skips this one (spec 0010, AC-11).
export const EducationForm = memo(function EducationForm({
  defaultValues,
  onValuesChange,
  editorLoadFailedLabel,
}: {
  defaultValues: EducationEntryInput[];
  onValuesChange: (value: EducationEntryInput[]) => void;
  editorLoadFailedLabel: string;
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

  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  function toggleCollapsed(id: string) {
    setCollapsedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  // Own independent DndContext, scoped to this section's own entries — see
  // the matching comment in employment-form.tsx for why not nested inside
  // the outer top-level-section DndContext.
  const entrySensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  function handleEntryDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }
    const oldIndex = fields.findIndex((field) => field.id === active.id);
    const newIndex = fields.findIndex((field) => field.id === over.id);
    if (oldIndex === -1 || newIndex === -1) {
      return;
    }
    move(oldIndex, newIndex);
  }

  // useWatch, not the watch() method returned from useForm — watch() doesn't
  // reliably trigger re-renders in a production build once useFieldArray is
  // also in play (confirmed via real E2E testing against a production
  // build: register()-bound field edits landed in RHF's internal state, but
  // never propagated to this component's re-render, so the live preview
  // silently kept showing stale/default data indefinitely).
  const items = useWatch({ control, name: "items" });
  const resumeId = useResumeId();
  useAutosave(items, (value, expectedUpdatedAt) =>
    saveEducationAction(value, resumeId, expectedUpdatedAt),
  );

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("education", entry, undefined, resumeId);
  });

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  return (
    <div className="flex flex-col gap-4">
      <DndContext
        id="education-entry-order"
        sensors={entrySensors}
        collisionDetection={closestCenter}
        onDragEnd={handleEntryDragEnd}
      >
        <SortableContext
          items={fields.map((field) => field.id)}
          strategy={verticalListSortingStrategy}
        >
          {fields.map((field, index) => {
            if (pendingIds.has(field.id)) {
              return (
                <Card key={field.id}>
                  <CardContent className="flex flex-row items-center justify-between">
                    <span className="t-body text-muted-foreground">Education entry removed.</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => undo(field.id)}>
                      Undo
                    </Button>
                  </CardContent>
                </Card>
              );
            }

            return (
              <SortableBlock
                key={field.id}
                id={field.id}
                title={summarizeEducation(items[index] ?? field)}
                compact
                collapsed={collapsedIds.has(field.id)}
                onToggleCollapsed={() => toggleCollapsed(field.id)}
                onMoveUp={() => move(index, index - 1)}
                onMoveDown={() => move(index, index + 1)}
                canMoveUp={index > 0}
                canMoveDown={index < fields.length - 1}
                actions={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => requestRemove(field.id)}
                    aria-label="Remove education entry"
                  >
                    ✕
                  </Button>
                }
              >
                <Card>
                  <CardContent className="flex flex-col gap-3">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`education-${index}-school`}>School</FieldLabel>
                        <Input
                          id={`education-${index}-school`}
                          {...register(`items.${index}.school`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`education-${index}-degree`}>Degree</FieldLabel>
                        <Input
                          id={`education-${index}-degree`}
                          {...register(`items.${index}.degree`)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`education-${index}-field`}>Field of study</FieldLabel>
                        <Input
                          id={`education-${index}-field`}
                          {...register(`items.${index}.field`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`education-${index}-start`}>Start</FieldLabel>
                        <Input
                          id={`education-${index}-start`}
                          type="month"
                          {...register(`items.${index}.startDate`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`education-${index}-end`}>End</FieldLabel>
                        <Input
                          id={`education-${index}-end`}
                          type="month"
                          disabled={items[index]?.current}
                          aria-invalid={!!errors.items?.[index]?.endDate}
                          {...register(`items.${index}.endDate`)}
                        />
                        {errors.items?.[index]?.endDate && (
                          <p className="t-caption text-destructive">
                            {errors.items[index]?.endDate?.message}
                          </p>
                        )}
                      </div>
                    </div>
                    <Controller
                      control={control}
                      name={`items.${index}.current`}
                      render={({ field: currentField }) => (
                        <Label className="t-body gap-2 font-normal">
                          <Checkbox
                            checked={currentField.value}
                            onCheckedChange={currentField.onChange}
                          />
                          Currently studying here
                        </Label>
                      )}
                    />
                    <div className="flex flex-col gap-1.5">
                      <FieldLabel htmlFor={`education-${index}-description`}>
                        Description
                      </FieldLabel>
                      <Controller
                        control={control}
                        name={`items.${index}.description`}
                        render={({ field: descriptionField }) => (
                          <DescriptionField
                            name={descriptionField.name}
                            loadFailedLabel={editorLoadFailedLabel}
                            id={`education-${index}-description`}
                            label="Description"
                            defaultValue={descriptionField.value}
                            onChange={descriptionField.onChange}
                          />
                        )}
                      />
                      <CharacterCounter
                        value={htmlToPlainText(items[index]?.description ?? "")}
                        max={SOFT_TEXT_LIMIT}
                      />
                    </div>
                  </CardContent>
                </Card>
              </SortableBlock>
            );
          })}
        </SortableContext>
      </DndContext>
      <Button
        type="button"
        variant="outline"
        onClick={() => append({ id: crypto.randomUUID(), ...defaultEducationEntry })}
      >
        Add education
      </Button>
    </div>
  );
});
