"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { useUiText } from "@/lib/i18n/ui-text-context";
import { createAutosaver, type AutosaveResult } from "@/lib/resume/autosaver";
import { registerSaver } from "@/lib/resume/page-saves";
import type { CheckedSection } from "@/lib/resume/section-versions";

type SectionOptions<T> = {
  section: CheckedSection;
  version: number;
  onLoad: (value: T) => void;
  sendNow?: never;
};
type SettingOptions = { sendNow: boolean; section?: never; version?: never; onLoad?: never };

// Saves `value` as it changes; see createAutosaver for the rules. A checked
// section passes its version, a setting does not.
//
// `value` and `version` seed the saver once, on the first render:
// that value is what the page loaded with, so it is not an edit, and a
// later router.refresh() (the app language switch) hands in new props
// beside old form text, which must not count as having seen a newer version.
export function useAutosave<T>(
  value: T,
  save: (value: T, expectedVersion: number) => Promise<AutosaveResult<T>>,
  { section, version, onLoad, sendNow }: SectionOptions<T> | Partial<SettingOptions> = {},
) {
  const text = useUiText("Builder");
  const [saver] = useState(() =>
    createAutosaver({ value, save, text, onLoad, sendNow }, section, version),
  );
  const state = useSyncExternalStore(saver.subscribe, saver.getState, saver.getState);

  useEffect(() => {
    saver.update({ value, save, text, onLoad, sendNow });
  });

  // By content, not reference: callers often pass a fresh array each render.
  const serialized = JSON.stringify(value);
  useEffect(() => {
    saver.edited();
  }, [saver, serialized]);

  // Leaving hides the page (cacheComponents keeps its state) or unmounts
  // it. Either way what was just typed is sent, not dropped with its timer.
  useEffect(() => {
    const unregister = registerSaver(saver);
    saver.shown();
    return () => {
      unregister();
      saver.left();
    };
  }, [saver]);

  return { ...state, loadNewer: saver.loadNewer, keepMine: saver.keepMine };
}
