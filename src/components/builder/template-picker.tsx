"use client";

import { useState } from "react";

import { saveAccentColorAction, saveTemplateAction } from "@/app/actions/resume";
import { ResumePreview } from "@/components/builder/resume-preview";
import { Button } from "@/components/ui/button";
import { useResumeId } from "@/lib/resume/resume-id-context";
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
    location: "Remote",
    summary: "",
    locale: "" as const,
    dateOfBirth: "",
    showDateOfBirth: false,
    maritalStatus: "",
    showMaritalStatus: false,
    nationality: "",
    photo: null,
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
  const [filter, setFilter] = useState<TemplateFilter>("all");
  const visibleTemplates = TEMPLATE_IDS.filter((id) => matchesFilter(id, filter));
  const resumeId = useResumeId();

  function selectAccentColor(color: string | null) {
    onAccentColorChange(color);
    void saveAccentColorAction(color, resumeId);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="mb-2 text-sm font-medium">Accent color</p>
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_ACCENT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Accent color ${color}`}
              aria-pressed={accentColor === color}
              onClick={() => selectAccentColor(color)}
              className={cn(
                "size-7 rounded-full border-2",
                accentColor === color ? "border-foreground" : "border-transparent",
              )}
              style={{ backgroundColor: color }}
            />
          ))}
          <label
            className="flex size-7 cursor-pointer items-center justify-center rounded-full border border-dashed border-border text-xs text-muted-foreground hover:bg-muted"
            aria-label="Custom accent color"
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
              Reset
            </Button>
          )}
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Template</p>
        <div className="mb-3 flex flex-wrap gap-1">
          {TEMPLATE_FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setFilter(option.id)}
              aria-pressed={filter === option.id}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium",
                filter === option.id
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {visibleTemplates.length === 0 ? (
          <p className="text-sm text-muted-foreground">No templates match this filter yet.</p>
        ) : (
          <div className="grid grid-cols-3 gap-4">
            {visibleTemplates.map((id) => {
              const caps = TEMPLATE_METADATA[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onValueChange(id);
                    void saveTemplateAction(id, resumeId);
                  }}
                  className={cn(
                    "flex flex-col gap-2 rounded-lg border-2 p-2 text-left transition-colors",
                    value === id ? "border-primary" : "border-transparent hover:border-border",
                  )}
                >
                  <div className="h-28 w-full overflow-hidden rounded-md border border-border bg-background">
                    <div className="w-[310%] origin-top-left scale-[0.32]">
                      <ResumePreview {...SAMPLE_DATA} templateId={id} accentColor={accentColor} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-medium">{caps.label}</span>
                    {caps.atsFriendly && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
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
