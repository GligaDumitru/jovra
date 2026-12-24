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
import { memo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { rewriteBulletAction } from "@/app/actions/ai";
import { saveEmploymentAction } from "@/app/actions/resume";
import { AiErrorMessage, toAiError, type AiError } from "@/components/builder/ai-error";
import { CharacterCounter } from "@/components/builder/character-counter";
import { DescriptionField } from "@/components/builder/description-field";
import { FieldLabel } from "@/components/builder/field-label";
import { RemovedEntryRow } from "@/components/builder/removed-entry-row";
import { RewriteSuggestionCard } from "@/components/builder/rewrite-suggestion-card";
import { SortableBlock } from "@/components/builder/sortable-block";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/locales";
import { fieldError, type ValidationLabels } from "@/lib/i18n/field-error";
import { useUiText, type UiText } from "@/lib/i18n/ui-text-context";
import { rangeText } from "@/lib/resume/format";
import { getBulletExamples } from "@/lib/resume/phrase-library";
import { useEntryList } from "@/lib/resume/use-entry-list";
import { htmlToPlainText, plainTextToHtml } from "@/lib/rich-text";
import {
  SOFT_TEXT_LIMIT,
  defaultEmploymentEntry,
  employmentSchema,
  type EmploymentEntryInput,
} from "@/lib/validations/resume";

const formSchema = z.object({ items: employmentSchema });
type FormValues = z.infer<typeof formSchema>;

// Falls back to a placeholder for a freshly append()-ed blank entry so
// the row never renders as just " · ".
function summarizePosition(entry: EmploymentEntryInput, t: UiText, present: string) {
  const heading =
    entry.title && entry.company
      ? t("titleAtCompany", { title: entry.title, company: entry.company })
      : entry.title || entry.company || t("newPosition");
  const range = rangeText(entry.startDate, entry.endDate, entry.current, present);
  return range ? `${heading} · ${range}` : heading;
}

// Memoised so a keystroke in another section skips this one (spec 0010, AC-11).
export const EmploymentForm = memo(function EmploymentForm({
  defaultValues,
  onValuesChange,
  editorLoadFailedLabel,
  validationLabels,
  documentLanguage,
}: {
  defaultValues: EmploymentEntryInput[];
  onValuesChange: (value: EmploymentEntryInput[]) => void;
  editorLoadFailedLabel: string;
  validationLabels: ValidationLabels;
  // A rewritten bullet goes into the document, so the AI writes it in the
  // resume's language (spec 0013, AC-8).
  documentLanguage: Locale;
}) {
  const t = useUiText("Builder.employment");
  const f = useUiText("Builder.form");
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

  const { fields, append, move, items, pendingIds, requestRemove, undo } = useEntryList({
    control,
    section: "employment",
    save: saveEmploymentAction,
    onValuesChange,
  });

  // Keyed by field.id (stable across reorders/removals, unlike index).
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

  // Own independent DndContext, scoped to this section's entries —
  // deliberately not nested inside builder-shell.tsx's top-level DndContext,
  // since entry reordering and section reordering are independent operations.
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

  const [rewritingIndex, setRewritingIndex] = useState<number | null>(null);
  const [rewriteError, setRewriteError] = useState<{ index: number; error: AiError } | null>(null);
  // Keyed by field.id, not index, since a pending suggestion belongs to a
  // specific entry even if reordering changes its index. A rewrite's
  // result lands here first as a proposal; Accept is what applies it.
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

  // Distinct from "Rewrite with AI" below, which needs existing text —
  // this targets the blank-field case: insert an example, then edit it.
  // Cycles per-entry through the category's example list on repeated clicks.
  const [exampleIndex, setExampleIndex] = useState<Record<string, number>>({});
  // DescriptionEditor is uncontrolled (Tiptap only reads its initial
  // content at mount) — bumping this per-field key forces a remount so an
  // external value change (insert example, AI rewrite) is actually picked up.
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

  // Rewrite operates on plain text, not HTML — a rewrite replaces existing
  // rich formatting with fresh plain text rather than trying to preserve it.
  async function handleRewrite(index: number, fieldId: string) {
    setRewriteError(null);
    setRewritingIndex(index);
    const result = await rewriteBulletAction(
      htmlToPlainText(getValues(`items.${index}.description`)),
      documentLanguage,
    );
    setRewritingIndex(null);
    const error = toAiError(result);
    if (error) {
      setRewriteError({ index, error });
      return;
    }
    if (result.data) {
      // A proposal, not written into the form yet — Accept applies it.
      setSuggestions((prev) => ({ ...prev, [fieldId]: result.data as string }));
    }
  }

  function acceptSuggestion(index: number, fieldId: string) {
    const text = suggestions[fieldId];
    if (!text) {
      return;
    }
    // The suggestion is plain text (spec 0007, AC-6), escaped into the
    // field's HTML here so nothing the model wrote can become markup.
    setValue(`items.${index}.description`, plainTextToHtml(text), { shouldDirty: true });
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
                <RemovedEntryRow
                  key={field.id}
                  label={t("removed")}
                  onUndo={() => undo(field.id)}
                />
              );
            }

            return (
              <SortableBlock
                key={field.id}
                id={field.id}
                title={summarizePosition(items[index] ?? field, t, f("present"))}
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
                    aria-label={t("remove")}
                  >
                    ✕
                  </Button>
                }
              >
                <Card>
                  <CardContent className="flex flex-col gap-3">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-company`}>
                          {t("company")}
                        </FieldLabel>
                        <Input
                          id={`employment-${index}-company`}
                          defaultValue={field.company}
                          {...register(`items.${index}.company`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-title`}>{t("title")}</FieldLabel>
                        <Input
                          id={`employment-${index}-title`}
                          defaultValue={field.title}
                          {...register(`items.${index}.title`)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-location`}>
                          {t("location")}
                        </FieldLabel>
                        <Input
                          id={`employment-${index}-location`}
                          defaultValue={field.location}
                          {...register(`items.${index}.location`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-start`}>{f("start")}</FieldLabel>
                        <Input
                          id={`employment-${index}-start`}
                          type="month"
                          defaultValue={field.startDate}
                          {...register(`items.${index}.startDate`)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <FieldLabel htmlFor={`employment-${index}-end`}>{f("end")}</FieldLabel>
                        <Input
                          id={`employment-${index}-end`}
                          type="month"
                          disabled={items[index]?.current}
                          aria-invalid={!!errors.items?.[index]?.endDate}
                          defaultValue={field.endDate}
                          {...register(`items.${index}.endDate`)}
                        />
                        {errors.items?.[index]?.endDate && (
                          <p className="t-caption text-destructive">
                            {fieldError(validationLabels, errors.items[index]?.endDate?.message)}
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
                          {t("current")}
                        </Label>
                      )}
                    />
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <FieldLabel htmlFor={`employment-${index}-description`}>
                          {f("description")}
                        </FieldLabel>
                        {!suggestions[field.id] && (
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => insertBulletExample(index, field.id)}
                            >
                              {f("insertExample")}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={rewritingIndex === index}
                              onClick={() => handleRewrite(index, field.id)}
                            >
                              {rewritingIndex === index ? t("rewriting") : t("rewrite")}
                            </Button>
                          </div>
                        )}
                      </div>
                      <Controller
                        control={control}
                        name={`items.${index}.description`}
                        render={({ field: descriptionField }) => (
                          <DescriptionField
                            name={descriptionField.name}
                            loadFailedLabel={editorLoadFailedLabel}
                            key={`${field.id}-${descriptionEditorKey[field.id] ?? 0}`}
                            id={`employment-${index}-description`}
                            label={f("description")}
                            defaultValue={descriptionField.value}
                            onChange={(html) => {
                              descriptionField.onChange(html);
                              // A manual edit implicitly rejects any pending
                              // suggestion — it no longer matches this text.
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
                        <AiErrorMessage error={rewriteError.error} className="t-caption" />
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
        {t("add")}
      </Button>
    </div>
  );
});
