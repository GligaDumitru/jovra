"use client";

import { useState } from "react";

import { MarginsAndPaddingsPanel } from "@/components/builder/margins-and-paddings-panel";
import { TemplatePicker } from "@/components/builder/template-picker";
import { TextSettingsPanel } from "@/components/builder/text-settings-panel";
import { cn } from "@/lib/utils";
import type { LayoutSettingsInput, TemplateId, TextSettingsInput } from "@/lib/validations/resume";

// The three sub-panels resume.io's own "Customize" tab shows (reference:
// design-reference/resume-io-shell/image{5,6,7}.png) — Epic 8 shipped
// across three PRs (8a/8b/8c), all now real. This panel just switches
// between them.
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
  layoutSettings,
  onLayoutSettingsChange,
}: {
  templateId: TemplateId;
  onTemplateChange: (value: TemplateId) => void;
  accentColor: string | null;
  onAccentColorChange: (value: string | null) => void;
  textSettings: TextSettingsInput;
  onTextSettingsChange: (value: TextSettingsInput) => void;
  layoutSettings: LayoutSettingsInput;
  onLayoutSettingsChange: (value: LayoutSettingsInput) => void;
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
              "t-body border-b-2 px-3 py-2 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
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
        <MarginsAndPaddingsPanel value={layoutSettings} onChange={onLayoutSettingsChange} />
      )}
    </div>
  );
}
