"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { memo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { saveLinksAction } from "@/app/actions/resume";
import { FieldLabel } from "@/components/builder/field-label";
import { RemovedEntryRow } from "@/components/builder/removed-entry-row";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { useEntryList } from "@/lib/resume/use-entry-list";
import {
  LINK_TYPES,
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
  const t = useUiText("Builder.links");
  const f = useUiText("Builder.form");
  const { register, control } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { items: defaultValues },
    mode: "onTouched",
  });

  const { fields, append, move, pendingIds, requestRemove, undo } = useEntryList({
    control,
    section: "links",
    save: saveLinksAction,
    onValuesChange,
  });

  return (
    <div className="flex flex-col gap-4">
      {fields.map((field, index) => {
        if (pendingIds.has(field.id)) {
          return (
            <RemovedEntryRow key={field.id} label={t("removed")} onUndo={() => undo(field.id)} />
          );
        }

        return (
          <Card key={field.id}>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="t-body font-medium text-muted-foreground">
                  {t("numbered", { n: index + 1 })}
                </span>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === 0}
                    onClick={() => move(index, index - 1)}
                    aria-label={f("moveUp")}
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === fields.length - 1}
                    onClick={() => move(index, index + 1)}
                    aria-label={f("moveDown")}
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => requestRemove(field.id)}
                    aria-label={t("remove")}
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
                  <FieldLabel htmlFor={`link-${index}-type`}>{t("type")}</FieldLabel>
                  <select
                    id={`link-${index}-type`}
                    className="md:t-body h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                    defaultValue={field.type}
                    {...register(`items.${index}.type`)}
                  >
                    {LINK_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`types.${type}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 flex flex-col gap-1.5">
                  <FieldLabel htmlFor={`link-${index}-url`}>{t("url")}</FieldLabel>
                  <Input
                    id={`link-${index}-url`}
                    type="url"
                    inputMode="url"
                    placeholder={t("urlPlaceholder")}
                    defaultValue={field.url}
                    {...register(`items.${index}.url`)}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <FieldLabel htmlFor={`link-${index}-label`}>{t("label")}</FieldLabel>
                <Input
                  id={`link-${index}-label`}
                  placeholder={t("labelPlaceholder")}
                  defaultValue={field.label}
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
        {t("add")}
      </Button>
    </div>
  );
});
