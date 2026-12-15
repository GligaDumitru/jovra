"use client";

import { stripPrivateParams } from "@/lib/analytics-url";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

// A client component because a server layout can't pass a function down.
export function VercelInsights() {
  return (
    <>
      <Analytics beforeSend={stripPrivateParams} />
      <SpeedInsights beforeSend={stripPrivateParams} />
    </>
  );
}
