"use client";

import { useState } from "react";

import { MarginsAndPaddingsPanel } from "@/components/builder/margins-and-paddings-panel";
import {
  PAGE_MARGIN_MAX,
  PAGE_MARGIN_MIN,
  SPACING_PT_MAX,
  SPACING_PT_MIN,
  defaultLayoutSettings,
  type LayoutSettingsInput,
} from "@/lib/validations/resume";

const MIN_STATE: LayoutSettingsInput = {
  pageFormat: "a4",
  dateFormat: "iso",
  marginTopBottom: PAGE_MARGIN_MIN,
  marginLeftRight: PAGE_MARGIN_MIN,
  sectionGap: SPACING_PT_MIN,
  titleGap: SPACING_PT_MIN,
  entryGap: SPACING_PT_MIN,
  contentGap: SPACING_PT_MIN,
};

const MAX_STATE: LayoutSettingsInput = {
  pageFormat: "letter",
  dateFormat: "short-month-year",
  marginTopBottom: PAGE_MARGIN_MAX,
  marginLeftRight: PAGE_MARGIN_MAX,
  sectionGap: SPACING_PT_MAX,
  titleGap: SPACING_PT_MAX,
  entryGap: SPACING_PT_MAX,
  contentGap: SPACING_PT_MAX,
};

function DemoSection({
  title,
  initial,
  width,
}: {
  title: string;
  initial: LayoutSettingsInput;
  width: number;
}) {
  const [settings, setSettings] = useState(initial);
  return (
    <section className="flex flex-col gap-3">
      <h1 className="px-6 text-sm font-semibold text-neutral-900">{title}</h1>
      <div className="border border-neutral-200 bg-white px-6 py-5" style={{ width }}>
        <MarginsAndPaddingsPanel value={settings} onChange={setSettings} />
      </div>
    </section>
  );
}

// Default/min/max states at two widths: 872px (824px content + 24px pad
// each side) matches docs/design/margins-panel.png pixel-for-pixel; 420px
// is a stand-in for the real Customize sidebar at a narrow viewport,
// checking the fluid (non-fixed-width) track/select still hold up there.
export function MarginsPanelDemo() {
  return (
    <div className="flex flex-col gap-10 bg-neutral-50 py-10">
      <DemoSection
        title="Default (matches the mockup, 872px)"
        initial={defaultLayoutSettings}
        width={872}
      />
      <DemoSection title="All sliders at minimum (872px)" initial={MIN_STATE} width={872} />
      <DemoSection title="All sliders at maximum (872px)" initial={MAX_STATE} width={872} />
      <DemoSection
        title="Default at a narrow width (420px, stand-in for the real sidebar)"
        initial={defaultLayoutSettings}
        width={420}
      />
    </div>
  );
}
