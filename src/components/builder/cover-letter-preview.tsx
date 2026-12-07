import { getCoverLetterCss } from "@/lib/pdf/template-styles";
import { resumeFontVariables } from "@/lib/resume/fonts";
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
    <div className={`cover-letter-sheet ${resumeFontVariables}`}>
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
        // Sanitized via DOMPurify at write time (saveCoverLetterAction), not
        // just trusted because it's self-authored — safe even though this is
        // now also the exact markup that gets rendered for PDF export.
        // dir="auto" (PRD §6.9/§6.10 — per-field directionality) so a
        // right-to-left letter body flows/aligns correctly.
        <div className="body" dir="auto" dangerouslySetInnerHTML={{ __html: body }} />
      ) : (
        <p className="t-body text-muted-foreground">Your cover letter will appear here.</p>
      )}
    </div>
  );
}
