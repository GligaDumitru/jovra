import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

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

// Epic 11 — DOCX export, scoped to the `minimal` template only (gated by
// TEMPLATE_METADATA[...].supportsDocxExport in the route handler, per the
// backlog's own explicit "a broken auto-generated DOCX is worse than
// honestly not offering one" stance). This is necessarily a SECOND,
// independent renderer, not a reuse of ResumePreview/getTemplateCss (Epic
// 1's shared render path) — the `docx` package builds a document from its
// own Paragraph/TextRun object model, not HTML/CSS, so there is no way to
// share that tree here. Reopens the preview/export-drift risk Epic 1
// closed for PDF, deliberately, as a documented and scoped trade-off.

export function formatMonthYear(value: string, format: DateFormat): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) {
    return value;
  }
  const [, year, month] = match;
  if (format === "numeric-slash") {
    return `${month}/${year}`;
  }
  if (format === "short-month-year") {
    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    const index = Number(month) - 1;
    return index >= 0 && index < 12 ? `${monthNames[index]} ${year}` : value;
  }
  return value;
}

export function dateRange(
  start: string,
  end: string,
  current: boolean,
  format: DateFormat,
): string {
  if (!start && !end && !current) {
    return "";
  }
  const formattedStart = start ? formatMonthYear(start, format) : "?";
  const formattedEnd = current ? "Present" : end ? formatMonthYear(end, format) : "?";
  return `${formattedStart} – ${formattedEnd}`;
}

type DescriptionBlock = { text: string; bullet: boolean };

// A deliberately reduced-fidelity HTML->DOCX-blocks converter — descriptions
// are real Tiptap rich text (Epic 17c), but reconstructing full run-level
// formatting (bold/italic/links/color) here would mean hand-writing an HTML
// parser against docx's object model for a template scope this small.
// Structure (paragraphs, list items) survives; inline formatting doesn't —
// the same documented trade-off the backlog names for this whole epic.
// Ordered vs. unordered lists both become plain bullets, for the same
// scope reason. Every <li>/<p>/<h1-6> becomes one block, in document
// order; nested <p> inside <li> collapses into that <li>'s block, not a
// separate one, since the regex's own match range (up to the matching
// </li>) is consumed before scanning resumes.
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
  } = data;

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
      text: personalDetails.fullName || "Your name",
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
      children.push(sectionHeading("Experience"));
      for (const item of employment) {
        children.push(
          entryHeading(
            `${item.title || "Untitled role"}${item.company ? ` · ${item.company}` : ""}`,
            dateRange(item.startDate, item.endDate, item.current, dateFormat),
          ),
        );
        if (item.description) {
          children.push(...descriptionParagraphs(item.description));
        }
      }
    } else if (key === "education" && education.length > 0) {
      children.push(sectionHeading("Education"));
      for (const item of education) {
        children.push(
          entryHeading(
            `${item.degree || "Untitled program"}${item.school ? ` · ${item.school}` : ""}`,
            dateRange(item.startDate, item.endDate, item.current, dateFormat),
          ),
        );
        if (item.description) {
          children.push(...descriptionParagraphs(item.description));
        }
      }
    } else if (key === "skills" && skills.length > 0) {
      children.push(sectionHeading("Skills"));
      children.push(new Paragraph({ text: skills.map((skill) => skill.name).join("  ·  ") }));
    } else if (key === "languages" && languages.length > 0) {
      children.push(sectionHeading("Languages"));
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
      children.push(sectionHeading(section.title || "Section"));
      for (const item of section.items) {
        children.push(
          entryHeading(
            `${item.heading || "Untitled"}${item.subheading ? ` · ${item.subheading}` : ""}`,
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
