"use client";

import { createContext } from "react";

import type { UiTextValue } from "./ui-text-store";

// The English text the root layout starts useAppText with (app-text.tsx).
// It never changes after the first render. Its own module, so
// vitest.setup.ts can read it while it mocks useAppText (spec 0013).
export const AppTextContext = createContext<UiTextValue | null>(null);
