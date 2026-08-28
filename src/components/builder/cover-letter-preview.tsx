import { cn } from "@/lib/utils";
import type { CoverLetterTemplateId } from "@/lib/validations/resume";

const TEMPLATE_CLASSES: Record<CoverLetterTemplateId, string> = {
  formal:
    "font-serif [&_p]:mb-4 [&_ul]:mb-4 [&_ol]:mb-4 [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5",
  modern:
    "[&_p]:mb-4 [&_ul]:mb-4 [&_ol]:mb-4 [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5",
};

export function CoverLetterPreview({
  body,
  templateId,
}: {
  body: string;
  templateId: CoverLetterTemplateId;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-8 text-card-foreground shadow-sm">
      {body ? (
        // Sanitized via DOMPurify at write time (saveCoverLetterAction), not
        // just trusted because it's self-authored — safe even if this is
        // ever rendered somewhere other users can see (e.g. a future
        // cover-letter share feature).
        <div
          className={cn("text-sm", TEMPLATE_CLASSES[templateId])}
          dangerouslySetInnerHTML={{ __html: body }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Your cover letter will appear here.</p>
      )}
    </div>
  );
}
