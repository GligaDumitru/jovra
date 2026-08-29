"use client";

import { useState } from "react";

import { TemplatePicker } from "@/components/builder/template-picker";
import { TextSettingsPanel } from "@/components/builder/text-settings-panel";
import { cn } from "@/lib/utils";
import type { TemplateId, TextSettingsInput } from "@/lib/validations/resume";

// The three sub-panels resume.io's own "Customize" tab shows (reference:
// design-reference/resume-io-shell/image{5,6,7}.png) — Epic 8 ships them
// one PR at a time. Template & Colors (8a) is real; Text (8b) and Layout
// (8c) render the same kind of "on the way" placeholder Epic 15 shipped
// for this whole tab before this epic existed, now scoped one level
// deeper instead of removed outright.
type CustomizeTab = "template" | "text" | "layout";

const TABS: { id: CustomizeTab; label: string }[] = [
  { id: "template", label: "Template & Colors" },
  { id: "text", label: "Text" },
  { id: "layout", label: "Layout" },
];

export function CustomizePanel({
  templateId,
  onTemplateChange,
  accentColor,
  onAccentColorChange,
  textSettings,
  onTextSettingsChange,
}: {
  templateId: TemplateId;
  onTemplateChange: (value: TemplateId) => void;
  accentColor: string | null;
  onAccentColorChange: (value: string | null) => void;
  textSettings: TextSettingsInput;
  onTextSettingsChange: (value: TextSettingsInput) => void;
}) {
  const [tab, setTab] = useState<CustomizeTab>("template");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-1 border-b border-border">
        {TABS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setTab(option.id)}
            aria-current={tab === option.id}
            className={cn(
              "border-b-2 px-3 py-2 text-sm font-medium",
              tab === option.id
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {tab === "template" && (
        <TemplatePicker
          value={templateId}
          onValueChange={onTemplateChange}
          accentColor={accentColor}
          onAccentColorChange={onAccentColorChange}
        />
      )}
      {tab === "text" && <TextSettingsPanel value={textSettings} onChange={onTextSettingsChange} />}
      {tab === "layout" && (
        <p className="text-sm text-muted-foreground">
          Page format, margins, and date-format controls are on the way.
        </p>
      )}
    </div>
  );
}
