"use client";

import { useState } from "react";

import {
  MarginsAndPaddingsPanel,
  defaultMarginsAndPaddingsSettings,
  type MarginsAndPaddingsSettings,
} from "@/components/builder/margins-and-paddings-panel";

const MIN_STATE: MarginsAndPaddingsSettings = {
  format: "a4",
  headerFooterIn: 0.5,
  topBottomIn: 1,
  leftRightIn: 1,
  sectionGapPt: 2,
  titleContentGapPt: 2,
  contentBlockGapPt: 2,
  innerBlockGapPt: 2,
  dateFormat: "iso",
};

const MAX_STATE: MarginsAndPaddingsSettings = {
  format: "letter",
  headerFooterIn: 2,
  topBottomIn: 3,
  leftRightIn: 3,
  sectionGapPt: 98,
  titleContentGapPt: 98,
  contentBlockGapPt: 98,
  innerBlockGapPt: 98,
  dateFormat: "short-month-year",
};

function DemoSection({ title, initial }: { title: string; initial: MarginsAndPaddingsSettings }) {
  const [settings, setSettings] = useState(initial);
  return (
    <section className="flex flex-col gap-3">
      <h1 className="px-6 text-sm font-semibold text-neutral-900">{title}</h1>
      <div className="w-fit border border-neutral-200">
        <MarginsAndPaddingsPanel value={settings} onChange={setSettings} />
      </div>
    </section>
  );
}

// Three states for pixel comparison against docs/design/margins-panel.png:
// the mockup's own default values, every slider pinned to its minimum, and
// every slider pinned to its maximum.
export function MarginsPanelDemo() {
  return (
    <div className="flex flex-col gap-10 bg-neutral-50 py-10">
      <DemoSection
        title="Default (matches the mockup)"
        initial={defaultMarginsAndPaddingsSettings}
      />
      <DemoSection title="All sliders at minimum" initial={MIN_STATE} />
      <DemoSection title="All sliders at maximum" initial={MAX_STATE} />
    </div>
  );
}
