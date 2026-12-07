import { cn } from "@/lib/utils";

// The decorative résumé on the home page. Purely illustrative — aria-hidden
// and built from bars rather than text, so it carries no copy a screen
// reader or a translation would need, apart from the two section labels.
//
// Every fill is a --document-* token, not --foreground/--primary/--border:
// this is a drawing of the artifact the product produces, and a document
// never inverts with the theme (see globals.css's --document block). Chip
// and Separator would be the registry parts for the skill pills and the
// section rules, but both are themeable chrome — Chip renders a focusable
// <button>, which has no business inside an aria-hidden subtree, and both
// paint from --border/--card, which go dark. Bars it is.
export function ResumeMock({
  labels,
  className,
}: {
  labels: { experience: string; skills: string };
  className?: string;
}) {
  return (
    <div
      data-slot="resume-mock"
      aria-hidden="true"
      className={cn("elev-2 rounded-canvas bg-canvas p-6", className)}
    >
      <div
        data-slot="resume-mock-page"
        className="elev-paper mx-auto flex max-w-sm flex-col gap-6 rounded-md bg-document p-8"
      >
        <div className="flex flex-col gap-2">
          <div className="h-4 w-2/3 rounded-full bg-document-ink" />
          <div className="h-2.5 w-1/3 rounded-full bg-document-ink-soft" />
        </div>
        <MockSection label={labels.experience}>
          <div className="h-2 w-full rounded-full bg-document-rule" />
          <div className="h-2 w-5/6 rounded-full bg-document-rule" />
          <div className="h-2 w-4/6 rounded-full bg-document-rule" />
        </MockSection>
        <MockSection label={labels.skills}>
          <div className="flex gap-2">
            <span className="h-5 w-16 rounded-full bg-document-rule" />
            <span className="h-5 w-20 rounded-full bg-document-rule" />
            <span className="h-5 w-14 rounded-full bg-document-rule" />
          </div>
        </MockSection>
      </div>
    </div>
  );
}

function MockSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div data-slot="resume-mock-section" className="flex flex-col gap-2">
      <p className="t-body border-b-2 border-document-accent pb-1.5 text-document-accent">
        {label}
      </p>
      {children}
    </div>
  );
}
