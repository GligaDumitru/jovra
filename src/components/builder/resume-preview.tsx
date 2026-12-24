"use client";

import {
  type CSSProperties,
  Fragment,
  memo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
} from "react";

import { CleanHtml } from "@/components/builder/clean-html";
import type { Locale } from "@/i18n/locales";
import { formatMessage } from "@/lib/i18n/format";
import { getTemplateCss } from "@/lib/pdf/template-styles";
import { useOnePageFit } from "@/lib/pdf/use-one-page-fit";
import { usePagedPreview } from "@/lib/pdf/use-paged-preview";
import type { DocumentMessages, DocumentText } from "@/lib/resume/document-text";
import { FONT_FAMILY_CSS } from "@/lib/resume/fonts";
import { dateRange, initials } from "@/lib/resume/format";
import { TEMPLATE_METADATA } from "@/lib/resume/template-metadata";
import type {
  CustomSectionInput,
  DateFormat,
  EducationEntryInput,
  EmploymentEntryInput,
  LanguageEntryInput,
  LayoutSettingsInput,
  LinkEntryInput,
  PageFormat,
  PersonalDetailsInput,
  SkillEntryInput,
  TemplateId,
  TextSettingsInput,
} from "@/lib/validations/resume";

// Font-size steps map to --user-font-scale, the same custom property
// useOnePageFit's compression levels scale by, so manual and auto-fit
// scaling compose through one var() chain.
const FONT_SIZE_SCALE: Record<NonNullable<TextSettingsInput["fontSize"]>, number> = {
  s: 0.9,
  m: 1,
  l: 1.1,
};

// Two-column templates route both which loop sections land in the sidebar
// vs. the main column, and where the name block itself sits, differently —
// this is the one place that routing lives, driven by templateId rather
// than the render tree branching by name in three separate spots. A
// two-column template with no entry here (shouldn't happen — every id with
// TEMPLATE_METADATA columns:2 needs one) falls back to an empty sidebar and
// a hidden name block via the `?? false` / `"span"`-only checks below.
const TWO_COLUMN_LAYOUT: Partial<
  Record<
    TemplateId,
    {
      // customTitle is only ever defined for a "custom:"-prefixed key — see
      // isSidebarLoopKey's lookup below. Most templates ignore it; Milan
      // needs it to single out a "Hobbies" section from any other custom
      // one.
      sidebarKeys: (key: string, customTitle?: string) => boolean;
      // "span": outside both columns, full width, above the split.
      // "sidebar" / "main": inside that column, as its own first item.
      nameBlockPlacement: "span" | "sidebar" | "main";
    }
  >
> = {
  professional: {
    sidebarKeys: (key) => key === "skills" || key === "languages",
    nameBlockPlacement: "span",
  },
  essential: {
    sidebarKeys: (key) => key === "skills" || key === "languages" || key.startsWith("custom:"),
    nameBlockPlacement: "main",
  },
  banner: {
    sidebarKeys: (key) => key === "skills" || key === "languages",
    nameBlockPlacement: "span",
  },
  confetti: {
    sidebarKeys: (key) => key === "skills" || key === "languages",
    nameBlockPlacement: "span",
  },
  ledger: {
    sidebarKeys: (key) => key === "skills" || key === "languages",
    nameBlockPlacement: "span",
  },
  atelier: {
    sidebarKeys: (key) => key === "skills" || key === "languages",
    nameBlockPlacement: "sidebar",
  },
  milan: {
    // Unlike essential, only a custom section actually titled "Hobbies"
    // joins the sidebar — the reference shows exactly Details/Links/
    // Skills/Languages/Hobbies there, nothing else. Any other custom
    // section (Awards, Certifications, ...) stays in the main column.
    sidebarKeys: (key, customTitle) =>
      key === "skills" ||
      key === "languages" ||
      (key.startsWith("custom:") && customTitle?.trim().toLowerCase() === "hobbies"),
    nameBlockPlacement: "span",
  },
};

// The pieces of a resume sheet, in the order a one column template stacks
// them. Two column templates place the same blocks per column below.
type Block = "name" | "contact" | "details" | "links" | "summary" | "sections";
const ONE_COLUMN_BLOCKS: Block[] = ["name", "contact", "details", "links", "summary", "sections"];

// data-section is inert for most templates but lets Essential's CSS route
// each section into its own grid column without per-template branching here.
// Employment and education share one entry layout: a title · subtitle
// line, an optional location, the date range, then the description.
type DatedEntry = {
  id: string;
  startDate: string;
  endDate: string;
  current: boolean;
  description: string;
  location?: string;
};

function DatedEntrySection<T extends DatedEntry>({
  section,
  heading,
  items,
  titleField,
  subtitleField,
  untitled,
  dateFormat,
  documentText,
}: {
  section: "employment" | "education";
  heading: string;
  items: T[];
  titleField: keyof T & string;
  subtitleField: keyof T & string;
  untitled: string;
  dateFormat: DateFormat;
  documentText: DocumentText;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section data-section={section}>
      <h3>{heading}</h3>
      {items.map((item) => {
        const title = item[titleField] as string;
        const subtitle = item[subtitleField] as string;
        return (
          <div key={item.id} className="entry">
            <div className="entry-row">
              <span className="entry-title" dir="auto">
                {title || untitled}
                {subtitle && ` · ${subtitle}`}
              </span>
              {/* Hidden by default so other templates render unaffected;
              only professional (matches the reference PDF) shows it. Only
              employment entries have a location. */}
              {item.location && (
                <span className="entry-location" dir="auto">
                  {item.location}
                </span>
              )}
              <span className="entry-meta">
                {dateRange(item.startDate, item.endDate, item.current, dateFormat, documentText)}
              </span>
            </div>
            {/* Cleaned on save and read on the server, and again here in the
            browser (spec 0007, AC-8). CleanHtml sets dir="auto" so a right to
            left bullet aligns without assuming the document's direction. */}
            {item.description && <CleanHtml className="entry-desc" html={item.description} />}
          </div>
        );
      })}
    </section>
  );
}

// Each skill/language is its own list item so an optional proficiency bar
// can render per item. Most templates render this list inline with a
// " · " separator; only Essential shows the level bar and stacks items.
function ProficiencyList({
  items,
  showLevel,
  text,
}: {
  text: DocumentMessages;
  items: { id: string; name: string; level?: number | null }[];
  // One section-wide toggle rather than per-item, so hiding levels doesn't
  // clear each entry's level — turning it back on restores them.
  showLevel: boolean;
}) {
  return (
    <ul className="proficiency-list">
      {items.map((item) => (
        <li key={item.id} className="proficiency-item">
          <span className="proficiency-name" dir="auto">
            {item.name}
          </span>
          {showLevel && item.level != null && (
            <span
              className="level-bar"
              data-level={item.level}
              role="img"
              aria-label={formatMessage(text.proficiency, { level: item.level })}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function SkillsSection({
  items,
  showLevel,
  text,
}: {
  items: SkillEntryInput[];
  showLevel: boolean;
  text: DocumentMessages;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section data-section="skills">
      <h3>{text.skills}</h3>
      <ProficiencyList items={items} showLevel={showLevel} text={text} />
    </section>
  );
}

function LanguagesSection({
  items,
  showLevel,
  text,
}: {
  items: LanguageEntryInput[];
  showLevel: boolean;
  text: DocumentMessages;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section data-section="languages">
      <h3>{text.languages}</h3>
      <ProficiencyList items={items} showLevel={showLevel} text={text} />
    </section>
  );
}

// Individually labeled rows instead of the single joined `.contact` line,
// for the professional template's sidebar layout. Hidden by default so
// other templates keep rendering `.contact` unaffected.
function DetailFieldsSection({
  personalDetails,
  text,
}: {
  personalDetails: PersonalDetailsInput;
  text: DocumentMessages;
}) {
  const fields: { label: string; value: string }[] = [
    { label: text.address, value: personalDetails.location },
    { label: text.phone, value: personalDetails.phone },
    { label: text.email, value: personalDetails.email },
    // Gated on the show* flags — never rendered just because a value exists.
    {
      label: text.dateOfBirth,
      value: personalDetails.showDateOfBirth ? personalDetails.dateOfBirth : "",
    },
    {
      label: text.maritalStatus,
      value: personalDetails.showMaritalStatus ? personalDetails.maritalStatus : "",
    },
    { label: text.nationality, value: personalDetails.nationality },
  ].filter((field) => field.value);

  if (fields.length === 0) {
    return null;
  }

  return (
    <section className="detail-fields" data-section="detail-fields">
      <h3>{text.details}</h3>
      {fields.map((field) => (
        <div key={field.label} className="detail-field">
          <span className="detail-label">{field.label}</span>
          <span className="detail-value" dir="auto">
            {field.value}
          </span>
        </div>
      ))}
    </section>
  );
}

// Own clickable list — `.contact` only ever shows link URLs as plain text,
// never a real <a>. Hidden by default, same as DetailFieldsSection above.
function LinksListSection({ items, text }: { items: LinkEntryInput[]; text: DocumentMessages }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="links-list" data-section="links-list">
      <h3>{text.links}</h3>
      {items.map((link) => (
        <a key={link.id} href={link.url} className="links-list-item" dir="auto">
          {/* Fallback label for a link with no explicit label. */}
          {link.label || text.linkTypes[link.type]}
        </a>
      ))}
    </section>
  );
}

function CustomSection({ section, text }: { section: CustomSectionInput; text: DocumentMessages }) {
  if (section.items.length === 0) {
    return null;
  }

  return (
    <section data-section="custom">
      <h3 dir="auto">{section.title || text.section}</h3>
      {section.items.map((item) => (
        <div key={item.id} className="entry">
          <div className="entry-row">
            <span className="entry-title" dir="auto">
              {item.heading || text.untitled}
              {item.subheading && ` · ${item.subheading}`}
            </span>
            {item.dateRange && <span className="entry-meta">{item.dateRange}</span>}
          </div>
          {item.description && <CleanHtml className="entry-desc" html={item.description} />}
        </div>
      ))}
    </section>
  );
}

// Rendered by both the live browser preview and the PDF export (same tree,
// same getTemplateCss(templateId) styling) so the two can never structurally
// drift. Class names here are plain semantic CSS, not Tailwind utilities —
// Tailwind's compiled output isn't available to the standalone HTML document
// Puppeteer renders.
function ResumePreviewImpl({
  personalDetails,
  links,
  employment,
  education,
  skills,
  skillsShowLevel = true,
  languages,
  languagesShowLevel = true,
  customSections,
  sectionOrder,
  templateId,
  accentColor,
  textSettings,
  layoutSettings,
  pageFormat: livePageFormat,
  onFitChange,
  paginated,
  onPageChange,
  batchMeasure = false,
  documentLanguage,
  documentMessages,
}: {
  // Spec 0013, AC-7: the language the document prints in (the row's
  // `documentLanguage`, or the UI locale for a sample with no row) and its
  // ResumeDocument text. Required, so no caller can forget them.
  documentLanguage: Locale;
  documentMessages: DocumentMessages;
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  // Defaults true so existing callers (PDF export, share page, thumbnails)
  // render unchanged until they pass the resume's real flag.
  skillsShowLevel?: boolean;
  languages: LanguageEntryInput[];
  languagesShowLevel?: boolean;
  customSections: CustomSectionInput[];
  sectionOrder: string[];
  templateId: TemplateId;
  // Omitted/null means use the template's own built-in accent.
  accentColor?: string | null;
  // Same override-vs-fallback shape as accentColor, one level per field.
  textSettings?: TextSettingsInput | null;
  layoutSettings?: LayoutSettingsInput | null;
  // Spec 0010, AC-6: the builder defers layoutSettings but keeps the page
  // format live, so the page box and its content never disagree on size.
  // Wins over layoutSettings.pageFormat; other callers leave it out.
  pageFormat?: PageFormat;
  // Callback, not rendered here — this tree also renders inside the PDF
  // export, share page, and thumbnails, which shouldn't show a fit badge.
  onFitChange?: (info: { level: number; overflowing: boolean }) => void;
  // Opt-in CSS-based page browsing. PDF export uses Puppeteer's own native
  // page-break pagination instead — a separate mechanism (render-pdf.ts).
  paginated?: boolean;
  onPageChange?: (info: {
    page: number;
    totalPages: number;
    goToPage: (page: number) => void;
  }) => void;
  // Spec 0010, AC-7: the builder only. Measures fit then paging in one
  // animation frame after a change, instead of synchronously on every
  // commit. Every other caller (print page and so PDF, share page, cards,
  // onboarding, template picker) leaves it off and measures as before.
  batchMeasure?: boolean;
}) {
  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    // Gated on the per-field show* flags — never rendered just because a
    // value exists.
    personalDetails.showDateOfBirth ? personalDetails.dateOfBirth : "",
    personalDetails.showMaritalStatus ? personalDetails.maritalStatus : "",
    personalDetails.nationality,
    ...links.map((link) => link.url),
  ].filter(Boolean);

  const customSectionIds = new Set(customSections.map((section) => section.id));
  const missingCustomKeys = customSections
    .map((section) => `custom:${section.id}`)
    .filter((key) => !sectionOrder.includes(key));
  // A resume's stored sectionOrder may predate the "languages" key — this
  // keeps languages visible everywhere once a resume has any, without a
  // DB migration.
  const missingLanguagesKey =
    languages.length > 0 && !sectionOrder.includes("languages") ? ["languages"] : [];
  const orderedKeys = [...sectionOrder, ...missingLanguagesKey, ...missingCustomKeys];

  const sheetRef = useRef<HTMLDivElement>(null);
  // Professional/Essential route sections into a left/right split via CSS
  // Grid. As individual grid items sharing the grid's rows, a tall item in
  // one column desyncs the other column's row heights — wrapping each
  // column into one .sidebar-stack/.main-stack element instead makes each
  // column a single grid item that sizes independently. See
  // use-paged-preview.ts for why these two refs also fix live pagination.
  const sidebarStackRef = useRef<HTMLDivElement>(null);
  const mainStackRef = useRef<HTMLDivElement>(null);
  const isTwoColumnTemplate = TEMPLATE_METADATA[templateId].columns === 2;
  const layout = TWO_COLUMN_LAYOUT[templateId];
  // Mirrors each template's own CSS grid-column routing in template-styles.ts.
  const isSidebarLoopKey = (key: string): boolean => {
    const customTitle = key.startsWith("custom:")
      ? customSections.find((section) => `custom:${section.id}` === key)?.title
      : undefined;
    return layout?.sidebarKeys(key, customTitle) ?? false;
  };
  // Excludes sectionOrder deliberately: reordering never changes total
  // height, so re-measuring on an order-only change is wasted work and
  // was a real source of reflow races against a drop.
  // Spec 0010, AC-7: stringify only when one of these inputs changes, not on
  // every render.
  const fitKey = useMemo(
    () =>
      JSON.stringify({
        personalDetails,
        links,
        employment,
        education,
        skills,
        languages,
        customSections,
        templateId,
        textSettings,
        layoutSettings,
      }),
    [
      personalDetails,
      links,
      employment,
      education,
      skills,
      languages,
      customSections,
      templateId,
      textSettings,
      layoutSettings,
    ],
  );
  const pageFormat: PageFormat = livePageFormat ?? layoutSettings?.pageFormat ?? "a4";
  const text = documentMessages;
  const documentText: DocumentText = useMemo(
    () => ({ language: documentLanguage, messages: documentMessages }),
    [documentLanguage, documentMessages],
  );
  const dateFormat: DateFormat = layoutSettings?.dateFormat ?? "iso";
  const {
    level,
    overflowing,
    measure: measureFit,
  } = useOnePageFit(sheetRef, fitKey, pageFormat, batchMeasure);
  useEffect(() => {
    onFitChange?.({ level, overflowing });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, overflowing]);

  // Must run after useOnePageFit — its measurement needs the DOM already
  // reflecting the settled, compressed layout, not the pre-compression one.
  const {
    page,
    totalPages,
    goToPage,
    measure: measurePages,
  } = usePagedPreview(
    sheetRef,
    isTwoColumnTemplate ? [sidebarStackRef, mainStackRef] : [sheetRef],
    Boolean(paginated),
    fitKey,
    pageFormat,
    batchMeasure,
  );

  // One frame for both, fit first so paging measures the settled fit. A new
  // change cancels the pending frame. data-fit-ready is off while a frame is
  // pending, so nothing waiting on it reads a layout that isn't measured yet.
  useEffect(() => {
    if (!batchMeasure) {
      return;
    }
    sheetRef.current?.removeAttribute("data-fit-ready");
    const frame = requestAnimationFrame(() => {
      measureFit();
      measurePages();
    });
    return () => cancelAnimationFrame(frame);
  }, [batchMeasure, fitKey, measureFit, measurePages]);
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

  // Pagination CSS zeroes .resume-sheet's own padding (its column-width
  // math needs clientWidth exact — see use-paged-preview.ts), so the
  // visual margin moves onto a wrapping frame instead, only in the
  // paginated case — .resume-sheet's clientWidth still shrinks correctly.
  const marginLr = layoutSettings?.marginLeftRight ? `${layoutSettings.marginLeftRight}in` : "48px";

  // Extracted to a variable so two-column templates can each place it at a
  // different spot without duplicating markup — Professional spans both
  // columns, Essential sits inside the main column. Avatar stays hidden by
  // default; Essential always shows it (with an initials fallback), other
  // templates only once a real photo exists.
  const nameBlock = (
    <div className="header-block" data-section="name">
      <div className="avatar" aria-hidden="true">
        {personalDetails.photo?.url && personalDetails.showPhoto ? (
          // next/image isn't available when this tree server-renders for
          // PDF export (Puppeteer). showPhoto lets a photo exist but stay
          // hidden for a given locale without deleting it.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={personalDetails.photo.url} alt="" width={480} height={480} />
        ) : (
          initials(personalDetails.fullName)
        )}
      </div>
      <div className="name-block">
        <h1 dir="auto">{personalDetails.fullName || text.yourName}</h1>
        {personalDetails.headline && (
          <p className="headline" dir="auto">
            {personalDetails.headline}
          </p>
        )}
      </div>
    </div>
  );

  const contactBlock = contactLine.length > 0 && (
    <p className="contact" data-section="details" dir="auto">
      {contactLine.join(" · ")}
    </p>
  );

  const summaryBlock = personalDetails.summary && (
    <p className="summary" data-section="summary" dir="auto">
      {personalDetails.summary}
    </p>
  );

  function renderLoopSection(key: string) {
    if (key === "employment") {
      return (
        <DatedEntrySection
          key={key}
          section="employment"
          heading={text.experience}
          items={employment}
          titleField="title"
          subtitleField="company"
          untitled={text.untitledRole}
          dateFormat={dateFormat}
          documentText={documentText}
        />
      );
    }
    if (key === "education") {
      return (
        <DatedEntrySection
          key={key}
          section="education"
          heading={text.education}
          items={education}
          titleField="degree"
          subtitleField="school"
          untitled={text.untitledProgram}
          dateFormat={dateFormat}
          documentText={documentText}
        />
      );
    }
    if (key === "skills") {
      return <SkillsSection key={key} items={skills} showLevel={skillsShowLevel} text={text} />;
    }
    if (key === "languages") {
      return (
        <LanguagesSection key={key} items={languages} showLevel={languagesShowLevel} text={text} />
      );
    }
    if (key.startsWith("custom:")) {
      const id = key.slice("custom:".length);
      if (!customSectionIds.has(id)) {
        return null;
      }
      const section = customSections.find((candidate) => candidate.id === id);
      return section ? <CustomSection key={key} section={section} text={text} /> : null;
    }
    return null;
  }

  // The one list of blocks both layouts draw from; each layout only picks
  // the order (and, for two columns, the column). "sections" is the
  // ordered loop sections that layout passes in.
  const blocks: Record<Exclude<Block, "sections">, ReactNode> = {
    name: nameBlock,
    contact: contactBlock,
    details: <DetailFieldsSection personalDetails={personalDetails} text={text} />,
    links: <LinksListSection items={links} text={text} />,
    summary: summaryBlock,
  };

  function placeBlocks(order: Block[], sectionKeys: string[] = []) {
    return order.map((block) => (
      <Fragment key={block}>
        {block === "sections" ? sectionKeys.map(renderLoopSection) : blocks[block]}
      </Fragment>
    ));
  }

  function namePlacedIn(spot: "span" | "sidebar" | "main"): Block[] {
    return layout?.nameBlockPlacement === spot ? ["name"] : [];
  }

  const sheet = (
    <div
      className="resume-sheet"
      // The document's language, for screen readers, hyphenation and the
      // browser's spell check (spec 0013, AC-7).
      lang={documentLanguage}
      // Scopes getTemplateCss's injected <style> to this instance, needed
      // once more than one ResumePreview can mount at a time.
      data-template={templateId}
      data-paginated={paginated ? "true" : undefined}
      ref={sheetRef}
      style={sheetStyle}
    >
      <style>{getTemplateCss(templateId)}</style>
      {isTwoColumnTemplate ? (
        <>
          {placeBlocks(namePlacedIn("span"))}
          <div className="sidebar-stack" ref={sidebarStackRef}>
            {placeBlocks(
              [...namePlacedIn("sidebar"), "contact", "details", "links", "sections"],
              orderedKeys.filter(isSidebarLoopKey),
            )}
          </div>
          <div className="main-stack" ref={mainStackRef}>
            {placeBlocks(
              [...namePlacedIn("main"), "summary", "sections"],
              orderedKeys.filter((key) => !isSidebarLoopKey(key)),
            )}
          </div>
        </>
      ) : (
        placeBlocks(ONE_COLUMN_BLOCKS, orderedKeys)
      )}
    </div>
  );

  if (!paginated) {
    return sheet;
  }

  return (
    <div
      className="resume-sheet-page-frame"
      style={{ paddingLeft: marginLr, paddingRight: marginLr, background: "#ffffff" }}
    >
      {sheet}
    </div>
  );
}

// Spec 0010, AC-6: the builder passes a deferred, memoised copy of its
// content, so a render of the form alone (a keystroke before the deferred
// copy catches up) skips the preview. Other callers render exactly as before.
export const ResumePreview = memo(ResumePreviewImpl);
