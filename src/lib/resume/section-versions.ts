import type {
  CoverLetterInput,
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  LanguageEntryInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
} from "@/lib/validations/resume";

// Spec 0014: the written sections a stale tab must not overwrite. Each has
// a counter on the resume (`sectionVersions.<section>`) that goes up by one
// on every write, and a save lands only when it started from the stored
// count. Everything else on a resume is a setting, where the last change
// wins.
export type SectionContent = {
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  languages: LanguageEntryInput[];
  customSections: CustomSectionInput[];
  coverLetter: CoverLetterInput;
};

export type CheckedSection = keyof SectionContent;

export const CHECKED_SECTIONS = [
  "personalDetails",
  "links",
  "employment",
  "education",
  "skills",
  "languages",
  "customSections",
  "coverLetter",
] as const satisfies readonly CheckedSection[];

export type SectionVersions = Record<CheckedSection, number>;

// A missing counter reads as 0: a section nobody has saved since the
// counters shipped, or a resume with no `sectionVersions` at all.
export function resolveSectionVersions(
  stored: Partial<Record<CheckedSection, number | null>> | null | undefined,
): SectionVersions {
  return Object.fromEntries(
    CHECKED_SECTIONS.map((section) => [section, stored?.[section] ?? 0]),
  ) as SectionVersions;
}

// What a refused save hands back: the version and content now stored, so
// the person can choose between that and their own.
export type SectionConflict<T> = { version: number; value: T };
