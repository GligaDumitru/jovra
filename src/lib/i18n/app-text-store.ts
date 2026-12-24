"use client";

import { createContext } from "react";

import type { UiTextValue } from "./ui-text-store";

// The context behind useAppText (app-text.tsx). Its own module, so
// vitest.setup.ts can read it while it mocks useAppText (spec 0013).
export type AppTextState = { value: UiTextValue; setValue: (value: UiTextValue) => void };

export const AppTextContext = createContext<AppTextState | null>(null);
