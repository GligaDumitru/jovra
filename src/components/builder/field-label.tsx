import type { ComponentProps } from "react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

// Resume Builder restyle (docs/restyle-backlog.md, Epic 6) — the spec calls
// for mono field labels only inside the builder's own edit forms, not
// app-wide (Auth/Account keep the plain Label). Thin wrapper reusing the
// .t-label type-scale class from Epic 1 rather than a second copy of its
// font/size/tracking values.
export function FieldLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return <Label className={cn("t-label text-muted-foreground", className)} {...props} />;
}
