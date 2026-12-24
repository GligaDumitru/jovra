import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

import type { DocumentText } from "@/lib/resume/document-text";
import { dateRange } from "@/lib/resume/format";
import type {
  CustomSectionInput,
  DateFormat,
  EducationEntryInput,
  EmploymentEntryInput,
  LanguageEntryInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
} from "@/lib/validations/resume";

// DOCX export, scoped to the `minimal` template only (gated by
// TEMPLATE_METADATA[...].supportsDocxExport in the route handler). This is
// necessarily a second, independent renderer, not a reuse of the shared
// ResumePreview/getTemplateCss path — the `docx` package builds from its
// own Paragraph/TextRun object model, not HTML/CSS.

type DescriptionBlock = { text: string; bullet: boolean };

// Deliberately reduced-fidelity HTML->DOCX-blocks converter: structure
// (paragraphs, list items) survives, inline formatting (bold/italic/links)
// doesn't — a scoped trade-off rather than hand-writing a full HTML parser
// against docx's object model. Ordered/unordered lists both become plain
// bullets for the same reason.
export function htmlToDocxBlocks(html: string): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  const blockPattern = /<(p|li|h[1-6])[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockPattern.exec(html)) !== null) {
    const [, tag, inner] = match;
    const text = inner
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();
    if (text) {
      blocks.push({ text, bullet: tag === "li" });
    }
  }
  if (blocks.length === 0) {
    const fallback = html
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (fallback) {
      blocks.push({ text: fallback, bullet: false });
    }
  }
  return blocks;
}

function descriptionParagraphs(html: string): Paragraph[] {
  return htmlToDocxBlocks(html).map(
    (block) =>
      new Paragraph({
        text: block.text,
        bullet: block.bullet ? { level: 0 } : undefined,
        spacing: { after: 60 },
      }),
  );
}

function sectionHeading(text: string): Paragraph {
  return new Paragraph({
    text,
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 120 },
  });
}

function entryHeading(title: string, meta: string): Paragraph {
  return new Paragraph({
    spacing: { before: 120, after: 40 },
    children: [
      new TextRun({ text: title, bold: true }),
      ...(meta ? [new TextRun({ text: `   ${meta}`, italics: true, color: "666666" })] : []),
    ],
  });
}

export type RenderDocxInput = {
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  languages: LanguageEntryInput[];
  customSections: CustomSectionInput[];
  sectionOrder: string[];
  dateFormat: DateFormat;
  // The row's documentLanguage and its ResumeDocument text (spec 0013, AC-7).
  document: DocumentText;
};

export async function renderResumeDocx(data: RenderDocxInput): Promise<Buffer> {
  const {
    personalDetails,
    links,
    employment,
    education,
    skills,
    languages,
    customSections,
    sectionOrder,
    dateFormat,
    document,
  } = data;
  const text = document.messages;

  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    personalDetails.showDateOfBirth ? personalDetails.dateOfBirth : "",
    personalDetails.showMaritalStatus ? personalDetails.maritalStatus : "",
    personalDetails.nationality,
    ...links.map((link) => link.url),
  ]
    .filter(Boolean)
    .join("  ·  ");

  const children: Paragraph[] = [
    new Paragraph({
      text: personalDetails.fullName || text.yourName,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.LEFT,
    }),
  ];

  if (personalDetails.headline) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: personalDetails.headline, italics: true })],
        spacing: { after: 80 },
      }),
    );
  }
  if (contactLine) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: contactLine, size: 20, color: "444444" })],
        spacing: { after: 120 },
      }),
    );
  }
  if (personalDetails.summary) {
    children.push(new Paragraph({ text: personalDetails.summary, spacing: { after: 120 } }));
  }

  const customSectionIds = new Set(customSections.map((section) => section.id));
  const missingCustomKeys = customSections
    .map((section) => `custom:${section.id}`)
    .filter((key) => !sectionOrder.includes(key));
  const missingLanguagesKey =
    languages.length > 0 && !sectionOrder.includes("languages") ? ["languages"] : [];
  const orderedKeys = [...sectionOrder, ...missingLanguagesKey, ...missingCustomKeys];

  for (const key of orderedKeys) {
    if (key === "employment" && employment.length > 0) {
      children.push(sectionHeading(text.experience));
      for (const item of employment) {
        children.push(
          entryHeading(
            `${item.title || text.untitledRole}${item.company ? ` · ${item.company}` : ""}`,
            dateRange(item.startDate, item.endDate, item.current, dateFormat, document),
          ),
        );
        if (item.description) {
          children.push(...descriptionParagraphs(item.description));
        }
      }
    } else if (key === "education" && education.length > 0) {
      children.push(sectionHeading(text.education));
      for (const item of education) {
        children.push(
          entryHeading(
            `${item.degree || text.untitledProgram}${item.school ? ` · ${item.school}` : ""}`,
            dateRange(item.startDate, item.endDate, item.current, dateFormat, document),
          ),
        );
        if (item.description) {
          children.push(...descriptionParagraphs(item.description));
        }
      }
    } else if (key === "skills" && skills.length > 0) {
      children.push(sectionHeading(text.skills));
      children.push(new Paragraph({ text: skills.map((skill) => skill.name).join("  ·  ") }));
    } else if (key === "languages" && languages.length > 0) {
      children.push(sectionHeading(text.languages));
      children.push(
        new Paragraph({ text: languages.map((language) => language.name).join("  ·  ") }),
      );
    } else if (key.startsWith("custom:")) {
      const id = key.slice("custom:".length);
      if (!customSectionIds.has(id)) {
        continue;
      }
      const section = customSections.find((candidate) => candidate.id === id);
      if (!section || section.items.length === 0) {
        continue;
      }
      children.push(sectionHeading(section.title || text.section));
      for (const item of section.items) {
        children.push(
          entryHeading(
            `${item.heading || text.untitled}${item.subheading ? ` · ${item.subheading}` : ""}`,
            item.dateRange,
          ),
        );
        if (item.description) {
          children.push(...descriptionParagraphs(item.description));
        }
      }
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  return Packer.toBuffer(doc);
}
