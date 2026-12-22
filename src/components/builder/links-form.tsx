"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { memo, useEffect } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { recordDeletedEntryAction, saveLinksAction } from "@/app/actions/resume";
import { FieldLabel } from "@/components/builder/field-label";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";
import {
  LINK_TYPES,
  LINK_TYPE_LABELS,
  type LinkEntryInput,
  defaultLinkEntry,
  linksSchema,
} from "@/lib/validations/resume";

const formSchema = z.object({ items: linksSchema });
type FormValues = z.infer<typeof formSchema>;

// Memoised so a keystroke in another section skips this one (spec 0010, AC-11).
export const LinksForm = memo(function LinksForm({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: LinkEntryInput[];
  onValuesChange: (value: LinkEntryInput[]) => void;
}) {
  const { register, control } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
    mode: "onTouched",
  });

  const { fields, append, remove, move } = useFieldArray({ control, name: "items" });

  // useWatch, not the watch() method returned from useForm — see the same
  // comment in employment-form.tsx for why.
  const items = useWatch({ control, name: "items" });
  const resumeId = useResumeId();
  useAutosave(items, (value, expectedUpdatedAt) =>
    saveLinksAction(value, resumeId, expectedUpdatedAt),
  );

  const { pendingIds, requestRemove, undo } = useUndoableRemove(fields, remove, items, (entry) => {
    void recordDeletedEntryAction("links", entry, undefined, resumeId);
  });

  useEffect(() => {
    onValuesChange(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);

  return (
    <div className="flex flex-col gap-4">
      {fields.map((field, index) => {
        if (pendingIds.has(field.id)) {
          return (
            <Card key={field.id}>
              <CardContent className="flex flex-row items-center justify-between">
                <span className="t-body text-muted-foreground">Link removed.</span>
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
                <span className="t-body font-medium text-muted-foreground">Link {index + 1}</span>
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
                    aria-label="Remove link"
                  >
                    ✕
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  {/* "Link type", not the bare "Type" — a generic label
                  Playwright's default substring getByLabel("Type") also
                  matched against any skill/language row's "Remove
                  TypeScript" button (its aria-label literally contains
                  "Type"), a real collision once a shared, unisolated test
                  document had both a "TypeScript" skill and a link on the
                  same page at once. Specific, not generic — same
                  reasoning as this app's "Skill"/"Language" input labels. */}
                  <FieldLabel htmlFor={`link-${index}-type`}>Link type</FieldLabel>
                  <select
                    id={`link-${index}-type`}
                    className="md:t-body h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                    {...register(`items.${index}.type`)}
                  >
                    {LINK_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {LINK_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 flex flex-col gap-1.5">
                  <FieldLabel htmlFor={`link-${index}-url`}>URL</FieldLabel>
                  <Input
                    id={`link-${index}-url`}
                    type="url"
                    inputMode="url"
                    placeholder="e.g. linkedin.com/in/you…"
                    {...register(`items.${index}.url`)}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <FieldLabel htmlFor={`link-${index}-label`}>Label (optional)</FieldLabel>
                <Input
                  id={`link-${index}-label`}
                  placeholder="e.g. Portfolio…"
                  {...register(`items.${index}.label`)}
                />
              </div>
            </CardContent>
          </Card>
        );
      })}
      <Button
        type="button"
        variant="outline"
        onClick={() => append({ id: crypto.randomUUID(), ...defaultLinkEntry })}
      >
        Add link
      </Button>
    </div>
  );
});
