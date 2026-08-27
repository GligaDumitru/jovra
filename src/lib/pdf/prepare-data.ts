import type {
  CoverLetterTemplateId,
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
  TemplateId,
} from "@/lib/validations/resume";

// A single shape every section renders through in the PDF template, so the
// Handlebars template doesn't need per-section-type logic — one generic
// {{#each sections}} block handles employment, education, and every custom
// section, with skills as the one "plain text" variant.
type PdfListItem = { title: string; meta: string; description: string };
type PdfSection =
  | { title: string; items: PdfListItem[]; text?: undefined }
  | { title: string; text: string; items?: undefined };

export type PdfTemplateData = {
  fullName: string;
  headline: string;
  contactLine: string;
  summary: string;
  sections: PdfSection[];
};

function formatDateRange(start: string, end: string, current: boolean) {
  if (!start && !end && !current) {
    return "";
  }
  return `${start || "?"} – ${current ? "Present" : end || "?"}`;
}

export function prepareTemplateData(resume: {
  personalDetails: PersonalDetailsInput;
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  customSections: CustomSectionInput[];
  sectionOrder: string[];
}): PdfTemplateData {
  const { personalDetails, employment, education, skills, customSections, sectionOrder } = resume;

  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    personalDetails.website,
  ]
    .filter(Boolean)
    .join(" · ");

  const customById = new Map(customSections.map((section) => [section.id, section]));
  const missingCustomKeys = customSections
    .map((section) => `custom:${section.id}`)
    .filter((key) => !sectionOrder.includes(key));
  const orderedKeys = [...sectionOrder, ...missingCustomKeys];

  const sections: PdfSection[] = [];

  for (const key of orderedKeys) {
    if (key === "employment" && employment.length > 0) {
      sections.push({
        title: "Experience",
        items: employment.map((item) => ({
          title: [item.title || "Untitled role", item.company].filter(Boolean).join(" · "),
          meta: formatDateRange(item.startDate, item.endDate, item.current),
          description: item.description,
        })),
      });
      continue;
    }

    if (key === "education" && education.length > 0) {
      sections.push({
        title: "Education",
        items: education.map((item) => ({
          title: [item.degree || "Untitled program", item.school].filter(Boolean).join(" · "),
          meta: formatDateRange(item.startDate, item.endDate, false),
          description: item.description,
        })),
      });
      continue;
    }

    if (key === "skills" && skills.length > 0) {
      sections.push({
        title: "Skills",
        text: skills.map((item) => item.name).join(" · "),
      });
      continue;
    }

    if (key.startsWith("custom:")) {
      const section = customById.get(key.slice("custom:".length));
      if (section && section.items.length > 0) {
        sections.push({
          title: section.title || "Section",
          items: section.items.map((item) => ({
            title: [item.heading || "Untitled", item.subheading].filter(Boolean).join(" · "),
            meta: item.dateRange,
            description: item.description,
          })),
        });
      }
    }
  }

  return {
    fullName: personalDetails.fullName || "Your name",
    headline: personalDetails.headline,
    contactLine,
    summary: personalDetails.summary,
    sections,
  };
}

const TEMPLATE_CSS: Record<TemplateId, string> = {
  minimal: `
    body { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: 48px; }
    h1 { font-size: 24px; font-weight: 600; margin: 0; }
    .headline { color: #52525b; margin: 2px 0 0; }
    .contact { color: #71717a; font-size: 12px; margin: 8px 0 0; }
    .summary { font-size: 13px; margin: 16px 0 0; white-space: pre-line; }
    section { margin-top: 24px; }
    h3 { font-size: 12px; font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: #71717a; margin: 0 0 8px; }
    .entry { margin-bottom: 12px; }
    .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .entry-title { font-weight: 500; font-size: 13px; }
    .entry-meta { font-size: 11px; color: #71717a; white-space: nowrap; }
    .entry-desc { font-size: 12px; margin: 4px 0 0; white-space: pre-line; }
    .text { font-size: 13px; margin: 0; }
  `,
  modern: `
    body { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: 48px; }
    h1 { font-size: 24px; font-weight: 600; margin: 0; color: #2563eb; }
    .headline { color: #52525b; margin: 2px 0 0; }
    .contact { color: #71717a; font-size: 12px; margin: 8px 0 0; }
    .summary { font-size: 13px; margin: 16px 0 0; white-space: pre-line; }
    section { margin-top: 24px; }
    h3 { font-size: 12px; font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: #2563eb; margin: 0 0 8px; border-left: 2px solid #2563eb; padding-left: 8px; }
    .entry { margin-bottom: 12px; }
    .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .entry-title { font-weight: 500; font-size: 13px; }
    .entry-meta { font-size: 11px; color: #71717a; white-space: nowrap; }
    .entry-desc { font-size: 12px; margin: 4px 0 0; white-space: pre-line; }
    .text { font-size: 13px; margin: 0; }
  `,
  classic: `
    body { font-family: Georgia, "Times New Roman", serif; color: #18181b; padding: 48px; text-align: center; }
    h1 { font-size: 24px; font-weight: 600; margin: 0; text-transform: uppercase; letter-spacing: 0.05em; }
    .headline { color: #52525b; margin: 2px 0 0; }
    .contact { color: #71717a; font-size: 12px; margin: 8px 0 0; }
    .summary { font-size: 13px; margin: 16px 0 0; white-space: pre-line; text-align: left; }
    section { margin-top: 24px; text-align: left; border-top: 1px solid #e4e4e7; padding-top: 16px; }
    h3 { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; margin: 0 0 8px; }
    .entry { margin-bottom: 12px; }
    .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .entry-title { font-weight: 500; font-size: 13px; }
    .entry-meta { font-size: 11px; color: #71717a; white-space: nowrap; }
    .entry-desc { font-size: 12px; margin: 4px 0 0; white-space: pre-line; }
    .text { font-size: 13px; margin: 0; }
  `,
};

export function getTemplateCss(templateId: TemplateId) {
  return TEMPLATE_CSS[templateId];
}

export type PdfCoverLetterData = {
  fullName: string;
  contactLine: string;
  date: string;
  body: string;
};

export function prepareCoverLetterData(input: {
  personalDetails: PersonalDetailsInput;
  body: string;
}): PdfCoverLetterData {
  const contactLine = [
    input.personalDetails.email,
    input.personalDetails.phone,
    input.personalDetails.location,
    input.personalDetails.website,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    fullName: input.personalDetails.fullName || "Your name",
    contactLine,
    date: new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    body: input.body,
  };
}

const COVER_LETTER_CSS: Record<CoverLetterTemplateId, string> = {
  formal: `
    body { font-family: Georgia, "Times New Roman", serif; color: #18181b; padding: 56px; font-size: 13px; line-height: 1.6; }
    .sender { font-weight: 600; }
    .contact { color: #52525b; font-size: 12px; margin: 2px 0 0; }
    .date { margin: 24px 0; color: #52525b; }
    .body p { margin: 0 0 14px; }
    .body ul, .body ol { margin: 0 0 14px; padding-left: 20px; }
  `,
  modern: `
    body { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: 56px; font-size: 13px; line-height: 1.6; }
    .sender { font-weight: 600; color: #2563eb; }
    .contact { color: #52525b; font-size: 12px; margin: 2px 0 0; }
    .date { margin: 24px 0; color: #52525b; }
    .body p { margin: 0 0 14px; }
    .body ul, .body ol { margin: 0 0 14px; padding-left: 20px; }
  `,
};

export function getCoverLetterCss(templateId: CoverLetterTemplateId) {
  return COVER_LETTER_CSS[templateId];
}
