import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
} from "@/lib/validations/resume";

// A compact, flattened shape for feeding a resume into an AI prompt as
// JSON — unrelated to rendering.
type SummaryListItem = { title: string; meta: string; description: string };
type SummarySection =
  | { title: string; items: SummaryListItem[]; text?: undefined }
  | { title: string; text: string; items?: undefined };

export type ResumeSummary = {
  fullName: string;
  headline: string;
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
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  customSections: CustomSectionInput[];
  sectionOrder: string[];
}): ResumeSummary {
  const { personalDetails, employment, education, skills, customSections, sectionOrder } = resume;

  // Only the name and what the user wrote about their work reach the model
  // (spec 0007, AC-9): no email, phone, location or links, and never date
  // of birth or marital status, even when the resume shows them. Don't
  // widen this to a blanket spread.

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
    summary: personalDetails.summary,
    sections,
  };
}
