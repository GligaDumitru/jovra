"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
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
import { Controller, useForm, useWatch } from "react-hook-form";

import { CharacterCounter } from "@/components/builder/character-counter";
import { DescriptionField } from "@/components/builder/description-field";
import { RemovedEntryRow } from "@/components/builder/removed-entry-row";
import { SortableBlock } from "@/components/builder/sortable-block";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { useEntryList } from "@/lib/resume/use-entry-list";
import { htmlToPlainText } from "@/lib/rich-text";
import {
  customSectionSchema,
  defaultCustomSectionItem,
  SOFT_TEXT_LIMIT,
  type CustomSectionInput,
  type CustomSectionItemInput,
} from "@/lib/validations/resume";

// Custom items are free-form (no fixed "title at company" shape), so the
// collapsed-row summary is just heading, or a placeholder for a blank item.
function summarizeItem(item: CustomSectionItemInput, newItem: string) {
  const heading = item.heading || newItem;
  return item.dateRange ? `${heading} · ${item.dateRange}` : heading;
}

// One custom section (title + its items) — independent so each can be its
// own draggable block; the parent (BuilderShell) assembles and autosaves
// the full customSections array.
// Memoised so a keystroke in another section skips this one (spec 0010, AC-11).
export const CustomSectionEditor = memo(function CustomSectionEditor({
  value,
  onValuesChange,
  onRemove,
  editorLoadFailedLabel,
}: {
  value: CustomSectionInput;
  // Stable handlers shared by every custom section; each call names its
  // section by `value.id` (spec 0010, AC-11).
  onValuesChange: (id: string, value: CustomSectionInput) => void;
  onRemove: (id: string) => void;
  editorLoadFailedLabel: string;
}) {
  const t = useUiText("Builder.custom");
  const f = useUiText("Builder.form");
  const { register, control } = useForm<CustomSectionInput>({
    resolver: zodResolver(customSectionSchema),
    defaultValues: value,
    mode: "onTouched",
  });

  // No `save` or `onValuesChange`: the parent saves the whole custom sections
  // list, and this editor pushes its whole value (title included) up below.
  const { fields, append, move, pendingIds, requestRemove, undo } = useEntryList({
    control,
    section: "custom",
    customSectionId: value.id,
  });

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

  // Own independent DndContext scoped to this section's items — not nested
  // inside the outer top-level-section DndContext (see employment-form.tsx).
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

  // useWatch, not watch(), as in use-entry-list.ts. Cast needed: useWatch
  // with no `name` types its return as DeepPartial, but defaultValues always
  // fully populates it here.
  const watched = useWatch({ control }) as CustomSectionInput;

  useEffect(() => {
    onValuesChange(value.id, watched);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(watched)]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <Input
          aria-label={t("title")}
          placeholder={t("titlePlaceholder")}
          defaultValue={value.title}
          {...register("title")}
          className="flex-1"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => onRemove(value.id)}
          aria-label={t("removeSection")}
        >
          ✕
        </Button>
      </div>
      <div className="flex flex-col gap-3 pl-4">
        <DndContext
          id={`custom-section-${value.id}-item-order`}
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
                    variant="card-sm"
                    onUndo={() => undo(field.id)}
                  />
                );
              }

              return (
                <SortableBlock
                  key={field.id}
                  id={field.id}
                  title={summarizeItem(watched.items?.[index] ?? field, t("newItem"))}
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
                      aria-label={t("removeItem")}
                    >
                      ✕
                    </Button>
                  }
                >
                  <Card size="sm">
                    <CardContent className="flex flex-col gap-2">
                      <div className="grid grid-cols-2 gap-3">
                        <Input
                          aria-label={t("heading")}
                          placeholder={t("heading")}
                          defaultValue={field.heading}
                          {...register(`items.${index}.heading`)}
                        />
                        <Input
                          aria-label={t("subheading")}
                          placeholder={t("subheading")}
                          defaultValue={field.subheading}
                          {...register(`items.${index}.subheading`)}
                        />
                      </div>
                      <Input
                        aria-label={t("dateRange")}
                        placeholder={t("dateRangePlaceholder")}
                        defaultValue={field.dateRange}
                        {...register(`items.${index}.dateRange`)}
                      />
                      <Controller
                        control={control}
                        name={`items.${index}.description`}
                        render={({ field: descriptionField }) => (
                          <DescriptionField
                            name={descriptionField.name}
                            loadFailedLabel={editorLoadFailedLabel}
                            label={f("description")}
                            placeholder={f("description")}
                            defaultValue={descriptionField.value}
                            onChange={descriptionField.onChange}
                          />
                        )}
                      />
                      <CharacterCounter
                        value={htmlToPlainText(watched.items?.[index]?.description ?? "")}
                        max={SOFT_TEXT_LIMIT}
                      />
                    </CardContent>
                  </Card>
                </SortableBlock>
              );
            })}
          </SortableContext>
        </DndContext>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => append({ id: crypto.randomUUID(), ...defaultCustomSectionItem })}
        >
          {t("add")}
        </Button>
      </div>
    </div>
  );
});
