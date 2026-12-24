"use client";

import { useState } from "react";

import { MarginsAndPaddingsPanel } from "@/components/builder/margins-and-paddings-panel";
import { TemplatePicker } from "@/components/builder/template-picker";
import { TextSettingsPanel } from "@/components/builder/text-settings-panel";
import type { Locale } from "@/i18n/locales";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { cn } from "@/lib/utils";
import type { LayoutSettingsInput, TemplateId, TextSettingsInput } from "@/lib/validations/resume";

// The three sub-panels resume.io's own "Customize" tab shows (reference:
// design-reference/resume-io-shell/image{5,6,7}.png) — Epic 8 shipped
// across three PRs (8a/8b/8c), all now real. This panel just switches
// between them.
type CustomizeTab = "template" | "text" | "layout";

// Labels come from Builder.customizeTabs, keyed by id.
const TABS: CustomizeTab[] = ["template", "text", "layout"];

export function CustomizePanel({
  templateId,
  onTemplateChange,
  accentColor,
  onAccentColorChange,
  textSettings,
  onTextSettingsChange,
  documentLanguage,
  onDocumentLanguageChange,
  layoutSettings,
  onLayoutSettingsChange,
}: {
  templateId: TemplateId;
  onTemplateChange: (value: TemplateId) => void;
  accentColor: string | null;
  onAccentColorChange: (value: string | null) => void;
  textSettings: TextSettingsInput;
  onTextSettingsChange: (value: TextSettingsInput) => void;
  documentLanguage: Locale;
  onDocumentLanguageChange: (value: Locale) => void;
  layoutSettings: LayoutSettingsInput;
  onLayoutSettingsChange: (value: LayoutSettingsInput) => void;
}) {
  const [tab, setTab] = useState<CustomizeTab>("template");
  const t = useUiText("Builder.customizeTabs");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-1 border-b border-border">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-current={tab === id}
            className={cn(
              "t-body border-b-2 px-3 py-2 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              tab === id
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(id)}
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
      {tab === "text" && (
        <TextSettingsPanel
          value={textSettings}
          onChange={onTextSettingsChange}
          documentLanguage={documentLanguage}
          onDocumentLanguageChange={onDocumentLanguageChange}
        />
      )}
      {tab === "layout" && (
        <MarginsAndPaddingsPanel value={layoutSettings} onChange={onLayoutSettingsChange} />
      )}
    </div>
  );
}
