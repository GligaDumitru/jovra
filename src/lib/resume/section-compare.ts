import type { z } from "zod";

import { cleanHtml } from "@/lib/clean-html";
import type { CheckedSection } from "@/lib/resume/section-versions";
import {
  coverLetterSchema,
  customSectionsSchema,
  educationSchema,
  employmentSchema,
  isHtmlFieldKey,
  languagesSchema,
  linksSchema,
  personalDetailsSchema,
  skillsSchema,
} from "@/lib/validations/resume";

// The photo is left out: it is saved on its own path, never by autosave.
const SCHEMAS: Record<CheckedSection, z.ZodType> = {
  personalDetails: personalDetailsSchema.omit({ photo: true }),
  links: linksSchema,
  employment: employmentSchema,
  education: educationSchema,
  skills: skillsSchema,
  languages: languagesSchema,
  customSections: customSectionsSchema,
  coverLetter: coverLetterSchema,
};

function comparable(section: CheckedSection, value: unknown): string | null {
  const parsed = SCHEMAS[section].safeParse(value);
  if (!parsed.success) {
    return null;
  }
  return JSON.stringify(parsed.data, (key, field) =>
    isHtmlFieldKey(key) && typeof field === "string" ? cleanHtml(field) : field,
  );
}

// Whether two values of a section would be stored as the same content (spec
// 0014). The server parses and cleans what it stores, so a trimmed space or
// an added `https://` must not read as someone else's edit. A value that
// does not parse only equals an identical one: at worst that shows a banner.
export function sameSection(section: CheckedSection, a: unknown, b: unknown): boolean {
  if (JSON.stringify(a) === JSON.stringify(b)) {
    return true;
  }
  const left = comparable(section, a);
  return left !== null && left === comparable(section, b);
}
