import { CleanHtml } from "@/components/builder/clean-html";
import { Button } from "@/components/ui/button";
import { LoadingSkeleton } from "@/components/ui/loading";

// The same glyphs and order as DescriptionEditor's toolbar, drawn disabled,
// so the frame keeps its height when the live editor swaps in.
const TOOLBAR = ["B", "I", "U", "S", "1.", "•", "🔗", "A", "▧"];

// What a description shows until the editor chunk arrives, or for good if
// it never does (spec 0010, AC-4, AC-5). It carries the editor's id and
// label but no contenteditable, so it can't take typing and nothing typed
// is lost. Stored HTML goes through CleanHtml like every preview.
export function ReadOnlyDescription({
  id,
  label,
  defaultValue,
}: {
  id?: string;
  label?: string;
  defaultValue: string;
}) {
  return (
    <div className="rounded-lg border border-border">
      <div
        aria-hidden="true"
        className="flex flex-wrap items-center gap-1 border-b border-border p-1.5"
      >
        {TOOLBAR.map((glyph) => (
          <Button key={glyph} type="button" variant="ghost" size="icon-sm" disabled tabIndex={-1}>
            {glyph}
          </Button>
        ))}
      </div>
      <div
        id={id}
        role="textbox"
        aria-label={label}
        aria-readonly="true"
        aria-multiline="true"
        className="t-body min-h-20 px-3 py-2 [&_a]:underline"
      >
        {defaultValue ? (
          <CleanHtml html={defaultValue} />
        ) : (
          <LoadingSkeleton className="my-1.5 w-2/3" />
        )}
      </div>
    </div>
  );
}
