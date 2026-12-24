"use client";

import { createContext } from "react";

// The context object behind useUiText (ui-text-context.tsx). Its own module,
// so vitest.setup.ts can read it while it mocks useUiText (spec 0013).
export type Catalog = { [key: string]: string | Catalog };
export type UiTextValue = { locale: string; messages: Catalog };

export const UiTextContext = createContext<UiTextValue | null>(null);
