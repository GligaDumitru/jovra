import { notFound } from "next/navigation";

import { MarginsPanelDemo } from "./margins-panel-demo";

// Internal design-review page only — not a real app route, so it's pulled
// out of production builds the same way a Storybook story would never
// ship. Still fully reachable in dev (`pnpm dev`) for comparing against
// docs/design/margins-panel.png pixel-for-pixel.
export default function MarginsPanelDemoPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  return <MarginsPanelDemo />;
}
