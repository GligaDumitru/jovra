import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
} from "@/lib/validations/resume";

// A compact, flattened shape for feeding a resume into an AI prompt as
// JSON (critique/keyword-gap/cover-letter-generation, src/app/actions/ai.ts)
// — unrelated to rendering. This used to double as the PDF template's data
// shape too, back when PDF export ran through a separate Handlebars
// template; export now server-renders the same React component the live
// preview uses (see ResumePreview's own comment), so this function's only
// remaining job is AI-prompt formatting.
type SummaryListItem = { title: string; meta: string; description: string };
type SummarySection =
  | { title: string; items: SummaryListItem[]; text?: undefined }
  | { title: string; text: string; items?: undefined };

export type ResumeSummary = {
  fullName: string;
  headline: string;
  contactLine: string;
  summary: string;
  sections: SummarySection[];
};

function formatDateRange(start: string, end: string, current: boolean) {
  if (!start && !end && !current) {
    return "";
  }
  return `${start || "?"} – ${current ? "Present" : end || "?"}`;
}

export function summarizeResumeForPrompt(resume: {
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  customSections: CustomSectionInput[];
  sectionOrder: string[];
}): ResumeSummary {
  const { personalDetails, links, employment, education, skills, customSections, sectionOrder } =
    resume;

  // Deliberately excludes dateOfBirth/maritalStatus even when shown on the
  // resume — these are exactly the culturally-sensitive fields PRD §5.4/§8.8
  // exists to protect, and an AI prompt has no legitimate need for them
  // regardless of the user's own display choice. Don't widen this to a
  // blanket personalDetails spread without checking this comment first.
  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    ...links.map((link) => link.url),
  ]
    .filter(Boolean)
    .join(" · ");

  const customById = new Map(customSections.map((section) => [section.id, section]));
  const missingCustomKeys = customSections
    .map((section) => `custom:${section.id}`)
    .filter((key) => !sectionOrder.includes(key));
  const orderedKeys = [...sectionOrder, ...missingCustomKeys];

  const sections: SummarySection[] = [];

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
          meta: formatDateRange(item.startDate, item.endDate, item.current),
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
