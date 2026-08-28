import type { CoverLetterTemplateId, TemplateId } from "@/lib/validations/resume";

// The single source of truth for what each resume template looks like —
// consumed identically by the live browser preview (ResumePreview, wrapped
// in a `.resume-sheet` element with this injected as a <style> tag) and the
// PDF export (the same component server-rendered to static HTML via
// react-dom/server, styled with this same string). One CSS string, one JSX
// tree, both renderers — see resume-preview.tsx and
// app/api/resumes/export/route.ts. Every selector is scoped under
// `.resume-sheet` so this is safe to inject into a live page alongside the
// rest of the app's own styles without leaking onto unrelated elements.
const TEMPLATE_CSS: Record<TemplateId, string> = {
  minimal: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: 48px; }
    .resume-sheet h1 { font-size: 24px; font-weight: 600; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: 12px; margin: 8px 0 0; }
    .resume-sheet .summary { font-size: 13px; margin: 16px 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: 24px; }
    .resume-sheet h3 { font-size: 12px; font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: #71717a; margin: 0 0 8px; }
    .resume-sheet .entry { margin-bottom: 12px; }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: 13px; }
    .resume-sheet .entry-meta { font-size: 11px; color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: 12px; margin: 4px 0 0; white-space: pre-line; }
    .resume-sheet .text { font-size: 13px; margin: 0; }
  `,
  modern: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: 48px; }
    .resume-sheet h1 { font-size: 24px; font-weight: 600; margin: 0; color: #2563eb; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: 12px; margin: 8px 0 0; }
    .resume-sheet .summary { font-size: 13px; margin: 16px 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: 24px; }
    .resume-sheet h3 { font-size: 12px; font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: #2563eb; margin: 0 0 8px; border-left: 2px solid #2563eb; padding-left: 8px; }
    .resume-sheet .entry { margin-bottom: 12px; }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: 13px; }
    .resume-sheet .entry-meta { font-size: 11px; color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: 12px; margin: 4px 0 0; white-space: pre-line; }
    .resume-sheet .text { font-size: 13px; margin: 0; }
  `,
  classic: `
    .resume-sheet { font-family: Georgia, "Times New Roman", serif; color: #18181b; padding: 48px; text-align: center; }
    .resume-sheet h1 { font-size: 24px; font-weight: 600; margin: 0; text-transform: uppercase; letter-spacing: 0.05em; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: 12px; margin: 8px 0 0; }
    .resume-sheet .summary { font-size: 13px; margin: 16px 0 0; white-space: pre-line; text-align: left; }
    .resume-sheet section { margin-top: 24px; text-align: left; border-top: 1px solid #e4e4e7; padding-top: 16px; }
    .resume-sheet h3 { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; margin: 0 0 8px; }
    .resume-sheet .entry { margin-bottom: 12px; }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: 13px; }
    .resume-sheet .entry-meta { font-size: 11px; color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: 12px; margin: 4px 0 0; white-space: pre-line; }
    .resume-sheet .text { font-size: 13px; margin: 0; }
  `,
};

export function getTemplateCss(templateId: TemplateId) {
  return TEMPLATE_CSS[templateId];
}

// Same reasoning as TEMPLATE_CSS above, for CoverLetterPreview /
// export-cover-letter/route.ts.
const COVER_LETTER_CSS: Record<CoverLetterTemplateId, string> = {
  formal: `
    .cover-letter-sheet { font-family: Georgia, "Times New Roman", serif; color: #18181b; padding: 56px; font-size: 13px; line-height: 1.6; }
    .cover-letter-sheet .sender { font-weight: 600; }
    .cover-letter-sheet .contact { color: #52525b; font-size: 12px; margin: 2px 0 0; }
    .cover-letter-sheet .date { margin: 24px 0; color: #52525b; }
    .cover-letter-sheet .body p { margin: 0 0 14px; }
    .cover-letter-sheet .body ul, .cover-letter-sheet .body ol { margin: 0 0 14px; padding-left: 20px; }
  `,
  modern: `
    .cover-letter-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: 56px; font-size: 13px; line-height: 1.6; }
    .cover-letter-sheet .sender { font-weight: 600; color: #2563eb; }
    .cover-letter-sheet .contact { color: #52525b; font-size: 12px; margin: 2px 0 0; }
    .cover-letter-sheet .date { margin: 24px 0; color: #52525b; }
    .cover-letter-sheet .body p { margin: 0 0 14px; }
    .cover-letter-sheet .body ul, .cover-letter-sheet .body ol { margin: 0 0 14px; padding-left: 20px; }
  `,
};

export function getCoverLetterCss(templateId: CoverLetterTemplateId) {
  return COVER_LETTER_CSS[templateId];
}
