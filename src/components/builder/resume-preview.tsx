"use client";

import { type CSSProperties, useEffect, useRef } from "react";

import { getTemplateCss } from "@/lib/pdf/template-styles";
import { useOnePageFit } from "@/lib/pdf/use-one-page-fit";
import { usePagedPreview } from "@/lib/pdf/use-paged-preview";
import { FONT_FAMILY_CSS } from "@/lib/resume/fonts";
import type {
  CustomSectionInput,
  DateFormat,
  EducationEntryInput,
  EmploymentEntryInput,
  LayoutSettingsInput,
  LinkEntryInput,
  PageFormat,
  PersonalDetailsInput,
  SkillEntryInput,
  TemplateId,
  TextSettingsInput,
} from "@/lib/validations/resume";

// Discrete font-size steps (Epic 8b) map to a --user-font-scale multiplier
// — the same custom property useOnePageFit's own compression levels
// already scale font-size by, so a manual "L" choice and an auto-fit
// compression step compose through the same var() chain rather than two
// unrelated mechanisms.
const FONT_SIZE_SCALE: Record<NonNullable<TextSettingsInput["fontSize"]>, number> = {
  s: 0.9,
  m: 1,
  l: 1.1,
};

// Reformats a raw <input type="month"> value (always "YYYY-MM") per Epic
// 8c's date-format setting — "iso" is a genuine no-op formatter (returns
// the value unchanged), matching what every resume rendered before this
// setting existed already showed, not just "the default" by convention.
function formatMonthYear(value: string, format: DateFormat): string {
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

function dateRange(start: string, end: string, current: boolean, format: DateFormat) {
  if (!start && !end && !current) {
    return "";
  }
  const formattedStart = start ? formatMonthYear(start, format) : "?";
  const formattedEnd = current ? "Present" : end ? formatMonthYear(end, format) : "?";
  return `${formattedStart} – ${formattedEnd}`;
}

function EmploymentSection({
  items,
  dateFormat,
}: {
  items: EmploymentEntryInput[];
  dateFormat: DateFormat;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3>Experience</h3>
      {items.map((item) => (
        <div key={item.id} className="entry">
          <div className="entry-row">
            <span className="entry-title">
              {item.title || "Untitled role"}
              {item.company && ` · ${item.company}`}
            </span>
            <span className="entry-meta">
              {dateRange(item.startDate, item.endDate, item.current, dateFormat)}
            </span>
          </div>
          {/* Real Tiptap HTML now (Epic 17c), sanitized at write time
          (saveEmploymentAction) — same pattern cover-letter-preview.tsx
          already uses for its own rich-text body, and free for PDF export
          too, since export renders this exact component (Epic 1). */}
          {item.description && (
            <div className="entry-desc" dangerouslySetInnerHTML={{ __html: item.description }} />
          )}
        </div>
      ))}
    </section>
  );
}

function EducationSection({
  items,
  dateFormat,
}: {
  items: EducationEntryInput[];
  dateFormat: DateFormat;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3>Education</h3>
      {items.map((item) => (
        <div key={item.id} className="entry">
          <div className="entry-row">
            <span className="entry-title">
              {item.degree || "Untitled program"}
              {item.school && ` · ${item.school}`}
            </span>
            <span className="entry-meta">
              {dateRange(item.startDate, item.endDate, item.current, dateFormat)}
            </span>
          </div>
          {item.description && (
            <div className="entry-desc" dangerouslySetInnerHTML={{ __html: item.description }} />
          )}
        </div>
      ))}
    </section>
  );
}

function SkillsSection({ items }: { items: SkillEntryInput[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3>Skills</h3>
      <p className="text">{items.map((item) => item.name).join(" · ")}</p>
    </section>
  );
}

function CustomSection({ section }: { section: CustomSectionInput }) {
  if (section.items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3>{section.title || "Section"}</h3>
      {section.items.map((item) => (
        <div key={item.id} className="entry">
          <div className="entry-row">
            <span className="entry-title">
              {item.heading || "Untitled"}
              {item.subheading && ` · ${item.subheading}`}
            </span>
            {item.dateRange && <span className="entry-meta">{item.dateRange}</span>}
          </div>
          {item.description && (
            <div className="entry-desc" dangerouslySetInnerHTML={{ __html: item.description }} />
          )}
        </div>
      ))}
    </section>
  );
}

// The single component both the live browser preview and the PDF export
// render — export server-renders this exact tree to static HTML (see
// app/api/resumes/export/route.ts) and styles it with the same
// getTemplateCss(templateId) string injected here as a <style> tag, so the
// two can never structurally drift the way a hand-maintained parallel
// template would. Every class name here (.entry, .entry-row, .entry-title,
// .entry-meta, .entry-desc, .headline, .contact, .summary, .text) is plain
// semantic CSS, not Tailwind utilities — Tailwind's compiled output isn't
// available to the standalone HTML document Puppeteer renders, so the look
// has to live in getTemplateCss instead, scoped under .resume-sheet so it's
// also safe to inject into the live app page without leaking onto anything
// else on screen.
export function ResumePreview({
  personalDetails,
  links,
  employment,
  education,
  skills,
  customSections,
  sectionOrder,
  templateId,
  accentColor,
  textSettings,
  layoutSettings,
  onFitChange,
  paginated,
  onPageChange,
}: {
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  customSections: CustomSectionInput[];
  sectionOrder: string[];
  templateId: TemplateId;
  // Epic 8a — optional override; omitted (or null) means "use this
  // template's own built-in accent," per template-styles.ts's
  // var(--accent-color, <default>) fallback on every rule that reads it.
  accentColor?: string | null;
  // Epic 8b — same override-vs-fallback shape as accentColor, one level
  // per field (font/line-height/font-size can each be set independently).
  textSettings?: TextSettingsInput | null;
  // Epic 8c — same shape again: page format/date format/margins/spacing,
  // each independently nullable.
  layoutSettings?: LayoutSettingsInput | null;
  // Builder-only UI hook (the "your resume is now 2 pages" indicator, per
  // PRD §6.9) — deliberately a callback, not something rendered inside this
  // component itself, since this same tree also renders inside the exported
  // PDF, the public share page, and the template-picker thumbnails, none of
  // which should ever show that badge.
  onFitChange?: (info: { level: number; overflowing: boolean }) => void;
  // Epic 13 — opt-in true paginated preview (CSS multi-column page-
  // browsing, layered on top of the compression above). Same opt-in-prop
  // shape as onFitChange: only the interactive builder preview passes
  // `paginated`/`onPageChange`, since PDF export/share page/thumbnails
  // must keep rendering the plain vertical flow they already use.
  paginated?: boolean;
  onPageChange?: (info: {
    page: number;
    totalPages: number;
    goToPage: (page: number) => void;
  }) => void;
}) {
  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    // Gated on the per-field show* flags (PRD §5.4/§8.8) — never rendered
    // just because a value exists, only when the user has actually chosen
    // to surface it (default suggested by locale, always overridable).
    personalDetails.showDateOfBirth ? personalDetails.dateOfBirth : "",
    personalDetails.showMaritalStatus ? personalDetails.maritalStatus : "",
    ...links.map((link) => link.url),
  ].filter(Boolean);

  const customSectionIds = new Set(customSections.map((section) => section.id));
  const missingCustomKeys = customSections
    .map((section) => `custom:${section.id}`)
    .filter((key) => !sectionOrder.includes(key));
  const orderedKeys = [...sectionOrder, ...missingCustomKeys];

  const sheetRef = useRef<HTMLDivElement>(null);
  // Deliberately excludes sectionOrder: reordering sections rearranges the
  // same content, it never changes total rendered height, so re-running the
  // measurement pass on an order-only change is both wasted work and (per a
  // real E2E flake this caused) an unnecessary source of extra reflows
  // racing against anything else happening on the page right after a drop.
  const fitKey = JSON.stringify({
    personalDetails,
    links,
    employment,
    education,
    skills,
    customSections,
    templateId,
    textSettings,
    layoutSettings,
  });
  const pageFormat: PageFormat = layoutSettings?.pageFormat ?? "a4";
  const dateFormat: DateFormat = layoutSettings?.dateFormat ?? "iso";
  const { level, overflowing } = useOnePageFit(sheetRef, fitKey, pageFormat);
  useEffect(() => {
    onFitChange?.({ level, overflowing });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, overflowing]);

  // Must be called after useOnePageFit above — React fires effects in
  // declaration order, and this hook's own measurement needs the DOM
  // already reflecting the settled, compressed layout from that hook's
  // effect, not the pre-compression one.
  const { page, totalPages, goToPage } = usePagedPreview(
    sheetRef,
    Boolean(paginated),
    fitKey,
    pageFormat,
  );
  useEffect(() => {
    if (paginated) {
      onPageChange?.({ page, totalPages, goToPage });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paginated, page, totalPages]);

  const sheetStyle: CSSProperties = {};
  if (accentColor) {
    (sheetStyle as Record<string, string>)["--accent-color"] = accentColor;
  }
  if (textSettings?.lineHeight) {
    (sheetStyle as Record<string, string>)["--user-line-height"] = String(
      textSettings.lineHeight / 100,
    );
  }
  if (textSettings?.fontSize) {
    (sheetStyle as Record<string, string>)["--user-font-scale"] = String(
      FONT_SIZE_SCALE[textSettings.fontSize],
    );
  }
  if (textSettings?.fontFamily) {
    sheetStyle.fontFamily = FONT_FAMILY_CSS[textSettings.fontFamily];
  }
  if (layoutSettings?.marginTopBottom) {
    (sheetStyle as Record<string, string>)["--margin-tb"] = `${layoutSettings.marginTopBottom}in`;
  }
  if (layoutSettings?.marginLeftRight) {
    (sheetStyle as Record<string, string>)["--margin-lr"] = `${layoutSettings.marginLeftRight}in`;
  }
  if (layoutSettings?.sectionGap) {
    (sheetStyle as Record<string, string>)["--section-gap"] = `${layoutSettings.sectionGap}pt`;
  }
  if (layoutSettings?.titleGap) {
    (sheetStyle as Record<string, string>)["--title-gap"] = `${layoutSettings.titleGap}pt`;
  }
  if (layoutSettings?.entryGap) {
    (sheetStyle as Record<string, string>)["--entry-gap"] = `${layoutSettings.entryGap}pt`;
  }
  if (layoutSettings?.contentGap) {
    (sheetStyle as Record<string, string>)["--content-gap"] = `${layoutSettings.contentGap}pt`;
  }

  return (
    <div
      className="resume-sheet"
      // Scopes getTemplateCss's injected <style> rules to this specific
      // instance — required once more than one ResumePreview can be
      // mounted at a time (Epic 8a's template gallery); see that
      // function's own comment for the cross-contamination bug this
      // fixes.
      data-template={templateId}
      data-paginated={paginated ? "true" : undefined}
      ref={sheetRef}
      style={sheetStyle}
    >
      <style>{getTemplateCss(templateId)}</style>
      <h1>{personalDetails.fullName || "Your name"}</h1>
      {personalDetails.headline && <p className="headline">{personalDetails.headline}</p>}
      {contactLine.length > 0 && <p className="contact">{contactLine.join(" · ")}</p>}
      {personalDetails.summary && <p className="summary">{personalDetails.summary}</p>}

      {orderedKeys.map((key) => {
        if (key === "employment") {
          return <EmploymentSection key={key} items={employment} dateFormat={dateFormat} />;
        }
        if (key === "education") {
          return <EducationSection key={key} items={education} dateFormat={dateFormat} />;
        }
        if (key === "skills") {
          return <SkillsSection key={key} items={skills} />;
        }
        if (key.startsWith("custom:")) {
          const id = key.slice("custom:".length);
          if (!customSectionIds.has(id)) {
            return null;
          }
          const section = customSections.find((candidate) => candidate.id === id);
          return section ? <CustomSection key={key} section={section} /> : null;
        }
        return null;
      })}
    </div>
  );
}
