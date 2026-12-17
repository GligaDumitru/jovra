import { cleanHtml } from "@/lib/clean-html";
import { getCoverLetterCss } from "@/lib/pdf/template-styles";
import type {
  CoverLetterTemplateId,
  LinkEntryInput,
  PersonalDetailsInput,
} from "@/lib/validations/resume";

// Shared with the PDF export the same way ResumePreview is (see that file's
// comment, and app/api/resumes/export-cover-letter/route.ts) — one JSX tree,
// server-rendered to static HTML for export, styled by the same
// getCoverLetterCss(templateId) string either way.
export function CoverLetterPreview({
  personalDetails,
  links,
  body,
  templateId,
}: {
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  body: string;
  templateId: CoverLetterTemplateId;
}) {
  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    ...links.map((link) => link.url),
  ].filter(Boolean);

  // No hardcoded locale — Intl.DateTimeFormat with an undefined locale uses
  // the runtime's own default rather than forcing en-US.
  const date = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <div className="cover-letter-sheet">
      <style>{getCoverLetterCss(templateId)}</style>
      <p className="sender" dir="auto">
        {personalDetails.fullName || "Your name"}
      </p>
      {contactLine.length > 0 && (
        <p className="contact" dir="auto">
          {contactLine.join(" · ")}
        </p>
      )}
      <p className="date">{date}</p>
      {body ? (
        // Cleaned on the server when saved, read and drafted by the AI, and
        // again here in the browser (spec 0007, AC-8). On the server, as for
        // the PDF print page, cleanHtml passes through: that data came
        // through sanitizeStoredResume. dir="auto" (PRD §6.9/§6.10) so a
        // right to left letter body flows and aligns correctly. The two
        // serialisations can differ slightly, and hydration keeps the
        // server markup, so the warning is suppressed (see CleanHtml).
        <div
          className="body"
          dir="auto"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: cleanHtml(body) }}
        />
      ) : (
        <p className="t-body text-muted-foreground">Your cover letter will appear here.</p>
      )}
    </div>
  );
}
