import "server-only";

import { z } from "zod";

import { sanitizeHtml } from "@/lib/sanitize-html";
import type { ImportedResume } from "@/lib/validations/ai";
import { FIELD_MAX, HTML_FIELD_MAX, safeLinkUrl, SECTION_CAPS } from "@/lib/validations/resume";

// The model's output is untrusted input: a hostile document can ask it for
// thousands of entries, megabyte fields or `javascript:` links. This holds
// it to what a manual save allows before anything is stored. Spec 0005,
// AC-7. Pure, so the unit tests can pin it.

const EMAIL_MAX = 254;
const emailSchema = z.email();

// The content fields only: the detected `documentLanguage` is an enum, not
// text, so the caller reads it from the input (spec 0013, AC-5).
export type ClampResult = { data: Omit<ImportedResume, "documentLanguage">; changed: string[] };

function trimAll<T>(value: T): T {
  if (typeof value === "string") {
    return value.trim() as T;
  }
  if (Array.isArray(value)) {
    return value.map(trimAll) as T;
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, trimAll(inner)]),
    ) as T;
  }
  return value;
}

function cutList<T>(list: T[], cap: number, path: string, changed: string[]): T[] {
  if (list.length <= cap) {
    return list;
  }
  changed.push(path);
  return list.slice(0, cap);
}

function cutText(value: string, max: number, path: string, changed: string[]): string {
  if (value.length <= max) {
    return value;
  }
  changed.push(path);
  return value.slice(0, max);
}

// A description is cleaned, and emptied when still over the cap: never cut
// partway, so no tag is ever split.
function cleanDescription(value: string, path: string, changed: string[]): string {
  const clean = sanitizeHtml(value);
  if (clean.length > HTML_FIELD_MAX) {
    changed.push(path);
    return "";
  }
  if (clean !== value) {
    changed.push(path);
  }
  return clean;
}

// Each cap is in order: trim, links, list lengths, plain text fields, email,
// summary, descriptions. `changed` lists the paths that changed beyond
// trimming whitespace: field paths and list names, never values.
export function clampImportedResume(input: ImportedResume): ClampResult {
  const changed: string[] = [];
  const data = trimAll(input);

  // Links: the import rule of the one link rule (AC-6). Too long or unsafe
  // drops the link; an empty URL carries nothing and drops it too.
  const links: ImportedResume["links"] = [];
  data.links.forEach((link, index) => {
    const url = link.url ? safeLinkUrl(link.url) : "";
    if (!url || url.length > FIELD_MAX.linkUrl) {
      if (link.url) {
        changed.push(`links.${index}.url`);
      }
      return;
    }
    if (url !== link.url) {
      changed.push(`links.${index}.url`);
    }
    links.push({ ...link, url });
  });

  const employment = cutList(data.employment, SECTION_CAPS.employment, "employment", changed);
  const education = cutList(data.education, SECTION_CAPS.education, "education", changed);
  const skills = cutList(data.skills, SECTION_CAPS.skills, "skills", changed);
  const languages = cutList(data.languages, SECTION_CAPS.languages, "languages", changed);
  const customSections = cutList(
    data.customSections,
    SECTION_CAPS.customSections,
    "customSections",
    changed,
  ).map((section, s) => ({
    ...section,
    items: cutList(
      section.items,
      SECTION_CAPS.customSectionItems,
      `customSections.${s}.items`,
      changed,
    ),
  }));
  const keptLinks = cutList(links, SECTION_CAPS.links, "links", changed);

  const pd = data.personalDetails;
  const email =
    pd.email && emailSchema.safeParse(pd.email).success && pd.email.length <= EMAIL_MAX
      ? pd.email
      : "";
  if (email !== pd.email) {
    changed.push("personalDetails.email");
  }

  return {
    changed,
    data: {
      personalDetails: {
        fullName: cutText(pd.fullName, FIELD_MAX.fullName, "personalDetails.fullName", changed),
        headline: cutText(pd.headline, FIELD_MAX.headline, "personalDetails.headline", changed),
        email,
        phone: cutText(pd.phone, FIELD_MAX.phone, "personalDetails.phone", changed),
        location: cutText(pd.location, FIELD_MAX.location, "personalDetails.location", changed),
        nationality: cutText(
          pd.nationality,
          FIELD_MAX.nationality,
          "personalDetails.nationality",
          changed,
        ),
        // Plain text, rendered as text, never as HTML: a length cap only.
        summary: cutText(pd.summary, HTML_FIELD_MAX, "personalDetails.summary", changed),
      },
      links: keptLinks.map((link, i) => ({
        ...link,
        label: cutText(link.label, FIELD_MAX.linkLabel, `links.${i}.label`, changed),
      })),
      employment: employment.map((entry, i) => {
        const at = `employment.${i}`;
        return {
          ...entry,
          company: cutText(entry.company, FIELD_MAX.company, `${at}.company`, changed),
          title: cutText(entry.title, FIELD_MAX.jobTitle, `${at}.title`, changed),
          location: cutText(entry.location, FIELD_MAX.location, `${at}.location`, changed),
          startDate: cutText(entry.startDate, FIELD_MAX.date, `${at}.startDate`, changed),
          endDate: cutText(entry.endDate, FIELD_MAX.date, `${at}.endDate`, changed),
          description: cleanDescription(entry.description, `${at}.description`, changed),
        };
      }),
      education: education.map((entry, i) => {
        const at = `education.${i}`;
        return {
          ...entry,
          school: cutText(entry.school, FIELD_MAX.school, `${at}.school`, changed),
          degree: cutText(entry.degree, FIELD_MAX.degree, `${at}.degree`, changed),
          field: cutText(entry.field, FIELD_MAX.field, `${at}.field`, changed),
          startDate: cutText(entry.startDate, FIELD_MAX.date, `${at}.startDate`, changed),
          endDate: cutText(entry.endDate, FIELD_MAX.date, `${at}.endDate`, changed),
          description: cleanDescription(entry.description, `${at}.description`, changed),
        };
      }),
      skills: skills.map((entry, i) => ({
        ...entry,
        name: cutText(entry.name, FIELD_MAX.skillName, `skills.${i}.name`, changed),
      })),
      languages: languages.map((entry, i) => ({
        ...entry,
        name: cutText(entry.name, FIELD_MAX.languageName, `languages.${i}.name`, changed),
      })),
      customSections: customSections.map((section, s) => ({
        ...section,
        title: cutText(section.title, FIELD_MAX.sectionTitle, `customSections.${s}.title`, changed),
        items: section.items.map((item, i) => {
          const at = `customSections.${s}.items.${i}`;
          return {
            ...item,
            heading: cutText(item.heading, FIELD_MAX.itemHeading, `${at}.heading`, changed),
            subheading: cutText(
              item.subheading,
              FIELD_MAX.itemSubheading,
              `${at}.subheading`,
              changed,
            ),
            dateRange: cutText(item.dateRange, FIELD_MAX.dateRange, `${at}.dateRange`, changed),
            description: cleanDescription(item.description, `${at}.description`, changed),
          };
        }),
      })),
    },
  };
}
