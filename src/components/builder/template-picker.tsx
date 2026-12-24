"use client";

import { useState } from "react";

import { saveAccentColorAction, saveTemplateAction } from "@/app/actions/resume";
import { ResumePreview } from "@/components/builder/resume-preview";
import { Button } from "@/components/ui/button";
import { useSampleDocumentText, useUiText } from "@/lib/i18n/ui-text-context";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { applyUpdatedAt, useResumeUpdatedAtRef } from "@/lib/resume/resume-updated-at-context";
import {
  TEMPLATE_FILTERS,
  TEMPLATE_METADATA,
  matchesFilter,
  type TemplateFilter,
} from "@/lib/resume/template-metadata";
import { cn } from "@/lib/utils";
import { PRESET_ACCENT_COLORS, TEMPLATE_IDS, type TemplateId } from "@/lib/validations/resume";

const SAMPLE_DATA = {
  personalDetails: {
    fullName: "Jordan Rivera",
    headline: "Product Designer",
    email: "jordan@example.com",
    phone: "",
    phoneCountry: "",
    location: "Remote",
    summary: "",
    locale: "" as const,
    dateOfBirth: "",
    showDateOfBirth: false,
    maritalStatus: "",
    showMaritalStatus: false,
    nationality: "",
    photo: null,
    showPhoto: false,
  },
  links: [],
  employment: [
    {
      id: "sample-1",
      company: "Acme Co",
      title: "Designer",
      location: "",
      startDate: "2022",
      endDate: "",
      current: true,
      description: "",
    },
  ],
  education: [],
  skills: [{ id: "sample-1", name: "Figma", level: null }],
  languages: [],
  customSections: [],
  sectionOrder: ["employment", "education", "skills", "languages"],
};

// Epic 8a's "Template & Colors" panel: template gallery (with filter chips
// over each template's real capability flags, template-metadata.ts) plus
// an accent-color picker that applies across whichever template is
// selected. Both controls autosave directly, same one-line-per-field
// pattern the rest of the builder uses (see saveTemplateAction's own
// existing call below) — no separate form/submit step.
export function TemplatePicker({
  value,
  onValueChange,
  accentColor,
  onAccentColorChange,
}: {
  value: TemplateId;
  onValueChange: (value: TemplateId) => void;
  accentColor: string | null;
  onAccentColorChange: (value: string | null) => void;
}) {
  const t = useUiText("Builder.template");
  const tt = useUiText("Templates");
  const sample = useSampleDocumentText();
  const [filter, setFilter] = useState<TemplateFilter>("all");
  const visibleTemplates = TEMPLATE_IDS.filter((id) => matchesFilter(id, filter));
  const resumeId = useResumeId();
  // Direct per-click saves (this component's own top comment) bypass
  // useAutosave entirely, so they update the shared stale-write ref
  // themselves — see resume-updated-at-context.tsx.
  const updatedAtRef = useResumeUpdatedAtRef();

  async function selectAccentColor(color: string | null) {
    onAccentColorChange(color);
    const result = await saveAccentColorAction(color, resumeId);
    applyUpdatedAt(updatedAtRef, result?.updatedAt);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="t-body mb-2 font-medium">{t("accentColor")}</p>
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_ACCENT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={t("accentColorNamed", { color })}
              aria-pressed={accentColor === color}
              onClick={() => selectAccentColor(color)}
              className={cn(
                "size-7 cursor-pointer rounded-full border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                accentColor === color ? "border-foreground" : "border-transparent",
              )}
              style={{ backgroundColor: color }}
            />
          ))}
          <label
            className="t-caption flex size-7 cursor-pointer items-center justify-center rounded-full border border-dashed border-border text-muted-foreground hover:bg-muted"
            aria-label={t("customAccentColor")}
          >
            +
            <input
              type="color"
              className="size-0 opacity-0"
              value={accentColor ?? "#18181b"}
              onChange={(event) => selectAccentColor(event.target.value)}
            />
          </label>
          {accentColor && (
            <Button type="button" variant="ghost" size="sm" onClick={() => selectAccentColor(null)}>
              {t("reset")}
            </Button>
          )}
        </div>
      </div>

      <div>
        <p className="t-body mb-2 font-medium">{t("title")}</p>
        <div className="mb-3 flex flex-wrap gap-1">
          {TEMPLATE_FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              aria-pressed={filter === option}
              className={cn(
                "t-caption cursor-pointer rounded-full border px-3 py-1 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                filter === option
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {tt(`filters.${option}`)}
            </button>
          ))}
        </div>
        {/* Was a hardcoded grid-cols-3 with zero responsive breakpoints —
        3 template thumbnails is comfortable on desktop but cramped on any
        phone width; 2-up below md, 3-up from true tablet width up.
        Thumbnails themselves already scale to their own cell's width (the
        w-[310%]/scale-[0.32] pair below), so this is a pure layout
        change, not a distortion risk. */}
        {visibleTemplates.length === 0 ? (
          <p className="t-body text-muted-foreground">{t("noMatch")}</p>
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {visibleTemplates.map((id) => {
              const caps = TEMPLATE_METADATA[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={async () => {
                    onValueChange(id);
                    const result = await saveTemplateAction(id, resumeId);
                    applyUpdatedAt(updatedAtRef, result?.updatedAt);
                  }}
                  className={cn(
                    "flex cursor-pointer flex-col gap-2 rounded-lg border-2 p-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    value === id ? "border-primary" : "border-transparent hover:border-border",
                  )}
                >
                  <div
                    aria-hidden="true"
                    className="h-28 w-full overflow-hidden rounded-md border border-border bg-background"
                  >
                    <div className="w-[310%] origin-top-left scale-[0.32]">
                      <ResumePreview
                        {...SAMPLE_DATA}
                        documentLanguage={sample.language}
                        documentMessages={sample.messages}
                        templateId={id}
                        accentColor={accentColor}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="t-body font-medium">{tt(`names.${id}`)}</span>
                    {caps.atsFriendly && (
                      <span className="t-caption rounded bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                        ATS
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
