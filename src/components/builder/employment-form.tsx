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
import { useEffect, useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { rewriteBulletAction } from "@/app/actions/ai";
import { recordDeletedEntryAction, saveEmploymentAction } from "@/app/actions/resume";
import { CharacterCounter } from "@/components/builder/character-counter";
import { DescriptionEditor } from "@/components/builder/description-editor";
import { FieldLabel } from "@/components/builder/field-label";
import { RewriteSuggestionCard } from "@/components/builder/rewrite-suggestion-card";
import { SortableBlock } from "@/components/builder/sortable-block";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getBulletExamples } from "@/lib/resume/phrase-library";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import { htmlToPlainText } from "@/lib/rich-text";
import {
  SOFT_TEXT_LIMIT,
  defaultEmploymentEntry,
  employmentSchema,
  type EmploymentEntryInput,
} from "@/lib/validations/resume";

const formSchema = z.object({ items: employmentSchema });
type FormValues = z.infer<typeof formSchema>;

function dateRange(start: string, end: string, current: boolean) {
  if (!start && !end && !current) {
    return "";
  }
  return `${start || "?"} – ${current ? "Present" : end || "?"}`;
}

// Collapsed-row summary (Epic 17b) — computed from fields that already
// exist, no new data needed. Falls back to a placeholder for a freshly
// `append()`-ed blank entry so the row never renders as just " · ".
function summarizePosition(entry: EmploymentEntryInput) {
  const heading = [entry.title, entry.company].filter(Boolean).join(" at ") || "New position";
  const range = dateRange(entry.startDate, entry.endDate, entry.current);
  return range ? `${heading} · ${range}` : heading;
}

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

  // Entry-level collapse (Epic 17b), keyed by field.id (stable across
  // reorders/removals, unlike index) — reuses Epic 16b's CollapsibleSection
  // primitive one level down rather than a second parallel implementation.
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

  // Own independent DndContext, scoped entirely to this section's own
  // entries — deliberately not nested inside the outer top-level-section
  // DndContext in builder-shell.tsx. dnd-kit supports multiple independent
  // contexts on one page cleanly; entry-reordering-within-a-section and
  // section-reordering-within-the-page are genuinely independent
  // operations, so true nesting would only invite id-collision edge cases
  // for no real benefit here.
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
    saveEmploymentAction(value, resumeId, expectedUpdatedAt),
  );

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("employment", entry, undefined, resumeId);
  });

  const [rewritingIndex, setRewritingIndex] = useState<number | null>(null);
  const [rewriteError, setRewriteError] = useState<{ index: number; message: string } | null>(null);
  // Suggestion card state (docs/restyle-backlog.md, Epic 6) — keyed by
  // field.id like descriptionEditorKey below, not index, since a pending
  // suggestion belongs to a specific entry even if reordering changes its
  // index. A rewrite's result lands here first as a proposal; Accept is
  // the only path that actually writes it into the form.
  const [suggestions, setSuggestions] = useState<Record<string, string>>({});
  function dismissSuggestion(fieldId: string) {
    setSuggestions((prev) => {
      if (!(fieldId in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  }

  // Static phrase library (PRD §3.8/§8.5/§17.8) — distinct from "Rewrite
  // with AI" below, which needs existing text to work with. This targets
  // the blank-field case: insert an example bullet, then edit it. Scoped by
  // this entry's own Title field, since the same job title convention the
  // original resume.io product used. Cycles per-entry (keyed by field.id)
  // through the category's example list on repeated clicks.
  const [exampleIndex, setExampleIndex] = useState<Record<string, number>>({});
  // DescriptionEditor is uncontrolled (Tiptap doesn't re-render on every
  // keystroke by design) — it only reads its initial content once, at
  // mount. When something *outside* the editor sets a fresh value (insert
  // example, AI rewrite), bumping this per-field key forces a remount so
  // the editor actually picks it up, the same forced-remount pattern
  // cover-letter-shell.tsx already uses for its own AI-generated content.
  const [descriptionEditorKey, setDescriptionEditorKey] = useState<Record<string, number>>({});
  function remountDescriptionEditor(fieldId: string) {
    setDescriptionEditorKey((prev) => ({ ...prev, [fieldId]: (prev[fieldId] ?? 0) + 1 }));
  }

  function insertBulletExample(index: number, fieldId: string) {
    const examples = getBulletExamples(getValues(`items.${index}.title`));
    const current = exampleIndex[fieldId] ?? 0;
    const next = current % examples.length;
    setValue(`items.${index}.description`, examples[next], { shouldDirty: true });
    onValuesChange(getValues("items"));
    setExampleIndex((prev) => ({ ...prev, [fieldId]: next + 1 }));
    remountDescriptionEditor(fieldId);
  }

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  // Rewrite (like insert-example) operates on plain text, not HTML —
  // sends/receives the visible words only, and a rewrite replaces existing
  // rich formatting with fresh plain text rather than trying to preserve
  // it (documented trade-off, not a silently-broken edge case).
  async function handleRewrite(index: number, fieldId: string) {
    setRewriteError(null);
    setRewritingIndex(index);
    const result = await rewriteBulletAction(
      htmlToPlainText(getValues(`items.${index}.description`)),
    );
    setRewritingIndex(null);
    if (result.error) {
      setRewriteError({ index, message: result.error });
      return;
    }
    if (result.data) {
      // Lands as a proposal, not written into the form yet — the
      // suggestion card's Accept button is what actually applies it.
      // Reword calls this same function again, replacing the pending text.
      setSuggestions((prev) => ({ ...prev, [fieldId]: result.data as string }));
    }
  }

  function acceptSuggestion(index: number, fieldId: string) {
    const text = suggestions[fieldId];
    if (!text) {
      return;
    }
    setValue(`items.${index}.description`, text, { shouldDirty: true });
    onValuesChange(getValues("items"));
    remountDescriptionEditor(fieldId);
    dismissSuggestion(fieldId);
  }

  return (
    <div className="flex flex-col gap-4">
      <DndContext
        id="employment-entry-order"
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
                    <span className="t-body text-muted-foreground">Position removed.</span>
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
                title={summarizePosition(items[index] ?? field)}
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
                    aria-label="Remove position"
                  >
                    ✕
                  </Button>
                }
              >
                <Card>
                  <CardContent className="flex flex-col gap-3">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-company`}>Company</FieldLabel>
                        <Input
                          id={`employment-${index}-company`}
                          {...register(`items.${index}.company`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-title`}>Title</FieldLabel>
                        <Input
                          id={`employment-${index}-title`}
                          {...register(`items.${index}.title`)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-location`}>Location</FieldLabel>
                        <Input
                          id={`employment-${index}-location`}
                          {...register(`items.${index}.location`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-start`}>Start</FieldLabel>
                        <Input
                          id={`employment-${index}-start`}
                          type="month"
                          {...register(`items.${index}.startDate`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-end`}>End</FieldLabel>
                        <Input
                          id={`employment-${index}-end`}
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
                          Currently working here
                        </Label>
                      )}
                    />
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <FieldLabel htmlFor={`employment-${index}-description`}>
                          Description
                        </FieldLabel>
                        {!suggestions[field.id] && (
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
                              onClick={() => handleRewrite(index, field.id)}
                            >
                              {rewritingIndex === index ? "Rewriting…" : "Rewrite with AI"}
                            </Button>
                          </div>
                        )}
                      </div>
                      <Controller
                        control={control}
                        name={`items.${index}.description`}
                        render={({ field: descriptionField }) => (
                          <DescriptionEditor
                            key={`${field.id}-${descriptionEditorKey[field.id] ?? 0}`}
                            id={`employment-${index}-description`}
                            label="Description"
                            defaultValue={descriptionField.value}
                            onChange={(html) => {
                              descriptionField.onChange(html);
                              // A manual edit while a suggestion is pending
                              // is treated as an implicit reject — the
                              // card only makes sense against the text it
                              // was generated from.
                              dismissSuggestion(field.id);
                            }}
                          />
                        )}
                      />
                      {suggestions[field.id] && (
                        <RewriteSuggestionCard
                          text={suggestions[field.id]}
                          generating={rewritingIndex === index}
                          onAccept={() => acceptSuggestion(index, field.id)}
                          onReword={() => handleRewrite(index, field.id)}
                        />
                      )}
                      <CharacterCounter
                        value={htmlToPlainText(items[index]?.description ?? "")}
                        max={SOFT_TEXT_LIMIT}
                      />
                      {rewriteError?.index === index && (
                        <p className="t-caption text-destructive">{rewriteError.message}</p>
                      )}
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
        onClick={() => append({ id: crypto.randomUUID(), ...defaultEmploymentEntry })}
      >
        Add position
      </Button>
    </div>
  );
}
