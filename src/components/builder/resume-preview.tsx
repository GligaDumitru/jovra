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
  LanguageEntryInput,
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

// Photo-less avatar fallback (Epic 14) — Essential is the first template
// with a real photo slot, but Epic 10 (photo upload) hasn't shipped yet;
// initials keep the slot looking intentional rather than empty until
// there's real photo data to render into it.
function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "";
  }
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function dateRange(start: string, end: string, current: boolean, format: DateFormat) {
  if (!start && !end && !current) {
    return "";
  }
  const formattedStart = start ? formatMonthYear(start, format) : "?";
  const formattedEnd = current ? "Present" : end ? formatMonthYear(end, format) : "?";
  return `${formattedStart} – ${formattedEnd}`;
}

// Every top-level <section> below carries data-section — inert for
// minimal/modern/classic (their CSS never references it), but what lets
// the Essential template's CSS route each section to its own grid column
// (template-styles.ts) without any per-template branching in this JSX.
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
    <section data-section="employment">
      <h3>Experience</h3>
      {items.map((item) => (
        <div key={item.id} className="entry">
          <div className="entry-row">
            <span className="entry-title" dir="auto">
              {item.title || "Untitled role"}
              {item.company && ` · ${item.company}`}
            </span>
            {/* Existing employment.location field, never rendered anywhere
            before this — hidden by default (HIDDEN_BY_DEFAULT_CSS) so
            every existing template's layout is byte-for-byte unaffected;
            only the professional template (pixel-matched to the user's
            reference PDF, which shows each role's location on its own
            header line) shows it. */}
            {item.location && (
              <span className="entry-location" dir="auto">
                {item.location}
              </span>
            )}
            <span className="entry-meta">
              {dateRange(item.startDate, item.endDate, item.current, dateFormat)}
            </span>
          </div>
          {/* Real Tiptap HTML now (Epic 17c), sanitized at write time
          (saveEmploymentAction) — same pattern cover-letter-preview.tsx
          already uses for its own rich-text body, and free for PDF export
          too, since export renders this exact component (Epic 1). dir="auto"
          (PRD §6.9/§6.10 — per-field directionality, not a whole-document
          flag) so a right-to-left bullet flows and aligns correctly without
          needing to know the document's other content is LTR. */}
          {item.description && (
            <div
              className="entry-desc"
              dir="auto"
              dangerouslySetInnerHTML={{ __html: item.description }}
            />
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
    <section data-section="education">
      <h3>Education</h3>
      {items.map((item) => (
        <div key={item.id} className="entry">
          <div className="entry-row">
            <span className="entry-title" dir="auto">
              {item.degree || "Untitled program"}
              {item.school && ` · ${item.school}`}
            </span>
            <span className="entry-meta">
              {dateRange(item.startDate, item.endDate, item.current, dateFormat)}
            </span>
          </div>
          {item.description && (
            <div
              className="entry-desc"
              dir="auto"
              dangerouslySetInnerHTML={{ __html: item.description }}
            />
          )}
        </div>
      ))}
    </section>
  );
}

// Each skill/language is its own list item rather than one joined string —
// needed so the optional proficiency-level (Epic 14) can render as a bar
// per item. minimal/modern/classic's CSS renders this list inline with a
// " · " separator, visually identical to the old joined-string version;
// only Essential's CSS shows .level-bar and stacks items one per line.
function ProficiencyList({
  items,
  showLevel,
}: {
  items: { id: string; name: string; level?: number | null }[];
  // resume.io-style redesign (2026-08-30) — a single section-wide toggle
  // (skillsShowLevel/languagesShowLevel on the resume itself), not a
  // per-item decision the way `item.level != null` alone used to be:
  // someone who wants levels hidden entirely shouldn't need to clear
  // every individual entry's level to get there, and un-hiding should
  // restore whatever levels were already set rather than losing them.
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
              aria-label={`Proficiency: ${item.level} of 5`}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function SkillsSection({ items, showLevel }: { items: SkillEntryInput[]; showLevel: boolean }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section data-section="skills">
      <h3>Skills</h3>
      <ProficiencyList items={items} showLevel={showLevel} />
    </section>
  );
}

function LanguagesSection({
  items,
  showLevel,
}: {
  items: LanguageEntryInput[];
  showLevel: boolean;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section data-section="languages">
      <h3>Languages</h3>
      <ProficiencyList items={items} showLevel={showLevel} />
    </section>
  );
}

// Personal-details fields rendered as individually labeled rows, instead
// of the existing `.contact` paragraph's single "·"-joined line — the
// professional template's reference PDF shows each detail (address, phone,
// email, date of birth, nationality) as its own labeled block in a sidebar,
// which a flat joined string can't be restyled into with CSS alone.
// Default-hidden (HIDDEN_BY_DEFAULT_CSS), same convention as
// avatar/level-bar: every other template keeps rendering `.contact`
// exactly as before, completely unaffected by this existing alongside it.
function DetailFieldsSection({ personalDetails }: { personalDetails: PersonalDetailsInput }) {
  const fields: { label: string; value: string }[] = [
    { label: "Address", value: personalDetails.location },
    { label: "Phone", value: personalDetails.phone },
    { label: "Email", value: personalDetails.email },
    // Same show*-flag gating as the existing contactLine (PRD §5.4/§8.8) —
    // never rendered just because a value exists.
    {
      label: "Date of birth",
      value: personalDetails.showDateOfBirth ? personalDetails.dateOfBirth : "",
    },
    {
      label: "Marital status",
      value: personalDetails.showMaritalStatus ? personalDetails.maritalStatus : "",
    },
    { label: "Nationality", value: personalDetails.nationality },
  ].filter((field) => field.value);

  if (fields.length === 0) {
    return null;
  }

  return (
    <section className="detail-fields" data-section="detail-fields">
      <h3>Details</h3>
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

// Fallback display text for a link with no explicit label — the reference
// PDF shows each link by its type ("Linkedin", "Website", "Github"), not
// its raw URL.
const LINK_TYPE_LABELS: Record<LinkEntryInput["type"], string> = {
  linkedin: "LinkedIn",
  portfolio: "Portfolio",
  other: "Website",
};

// Links rendered as their own clickable list — the existing `.contact`
// line only ever includes link *URLs* inline as plain text (never a real
// <a href>). Same default-hidden convention as DetailFieldsSection above.
function LinksListSection({ items }: { items: LinkEntryInput[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="links-list" data-section="links-list">
      <h3>Links</h3>
      {items.map((link) => (
        <a key={link.id} href={link.url} className="links-list-item" dir="auto">
          {link.label || LINK_TYPE_LABELS[link.type]}
        </a>
      ))}
    </section>
  );
}

function CustomSection({ section }: { section: CustomSectionInput }) {
  if (section.items.length === 0) {
    return null;
  }

  return (
    <section data-section="custom">
      <h3 dir="auto">{section.title || "Section"}</h3>
      {section.items.map((item) => (
        <div key={item.id} className="entry">
          <div className="entry-row">
            <span className="entry-title" dir="auto">
              {item.heading || "Untitled"}
              {item.subheading && ` · ${item.subheading}`}
            </span>
            {item.dateRange && <span className="entry-meta">{item.dateRange}</span>}
          </div>
          {item.description && (
            <div
              className="entry-desc"
              dir="auto"
              dangerouslySetInnerHTML={{ __html: item.description }}
            />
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
  skillsShowLevel = true,
  languages,
  languagesShowLevel = true,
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
  // resume.io-style redesign (2026-08-30) — defaults true so every
  // existing caller (PDF export, share page, template-picker thumbnails)
  // keeps rendering levels exactly as it always has until each is
  // explicitly updated to pass the resume's own real flag.
  skillsShowLevel?: boolean;
  // Epic 14 — same nullable-per-item proficiency shape as skills, its own
  // section (only ever non-empty once a resume has real language entries).
  languages: LanguageEntryInput[];
  languagesShowLevel?: boolean;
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
  // shape as onFitChange: the interactive builder preview and the public
  // share page (shared-resume-viewer.tsx) both pass `paginated`/
  // `onPageChange`; PDF export and the template-picker thumbnails must
  // keep rendering the plain vertical flow they already use — export in
  // particular relies on Puppeteer's own native page-break pagination,
  // a separate mechanism from this CSS-multicol one (see render-pdf.ts).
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
    // Epic 14 — nationality, same flat contact line every template
    // already renders; Essential's CSS just moves this whole line into
    // the sidebar rather than pulling it apart into a separate list.
    personalDetails.nationality,
    ...links.map((link) => link.url),
  ].filter(Boolean);

  const customSectionIds = new Set(customSections.map((section) => section.id));
  const missingCustomKeys = customSections
    .map((section) => `custom:${section.id}`)
    .filter((key) => !sectionOrder.includes(key));
  // Same missing-key-append reasoning as missingCustomKeys above, for the
  // same reason: a resume's stored sectionOrder may predate the
  // "languages" key entirely (Epic 14), and unlike the builder's own
  // client-side deriveSectionOrder, every other consumer of this
  // component (PDF export, the share page, thumbnails) reads whatever
  // order is actually stored — this keeps languages visible everywhere
  // once a resume has any, without needing a DB migration.
  const missingLanguagesKey =
    languages.length > 0 && !sectionOrder.includes("languages") ? ["languages"] : [];
  const orderedKeys = [...sectionOrder, ...missingLanguagesKey, ...missingCustomKeys];

  const sheetRef = useRef<HTMLDivElement>(null);
  // Professional/Essential route sections into a left/right split via CSS
  // Grid — but as *individual* grid items sharing the grid's own rows, one
  // column's row height desyncs badly the moment the other column's item in
  // that row is much taller (a long Employment entry, say): CSS Grid has no
  // way to let two columns flow at independent heights when their items
  // remain siblings sharing row tracks, dense packing or not. Wrapping each
  // column's sections into one .sidebar-stack/.main-stack element instead
  // means each column is a *single* grid item — its own internal block flow
  // sizes it independently, with no row-sharing left to desync. Every other
  // template keeps today's flat, wrapper-free structure (unaffected either
  // way, since they're single-column). See use-paged-preview.ts for why
  // these two refs (rather than sheetRef alone) also fix live pagination.
  const sidebarStackRef = useRef<HTMLDivElement>(null);
  const mainStackRef = useRef<HTMLDivElement>(null);
  const isTwoColumnTemplate = templateId === "professional" || templateId === "essential";
  // Mirrors each template's own CSS grid-column routing in
  // template-styles.ts (kept only here, for the two templates that need
  // independent-column flow) — which loop-rendered section keys belong in
  // the sidebar column vs. the main column.
  const isSidebarLoopKey = (key: string): boolean => {
    if (templateId === "professional") {
      return key === "skills" || key === "languages";
    }
    if (templateId === "essential") {
      return key === "skills" || key === "languages" || key.startsWith("custom:");
    }
    return false;
  };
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
    languages,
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
    isTwoColumnTemplate ? [sidebarStackRef, mainStackRef] : [sheetRef],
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

  // Epic 13's pagination CSS zeroes .resume-sheet's own left/right padding
  // deliberately — its multi-column engine needs column-width to equal the
  // element's clientWidth exactly, and real padding there would throw that
  // off (see use-paged-preview.ts's own comment for the full reasoning).
  // The visual cost was a paginated preview with no side margins at all,
  // unlike a real page — fixed here by moving the SAME margin value onto a
  // new outer frame instead: it wraps .resume-sheet only in the paginated
  // case (PDF export/share page/template-picker thumbnails render nothing
  // extra, completely unaffected), so .resume-sheet's own clientWidth
  // shrinks by the margin and the existing column-width math in
  // use-paged-preview.ts stays correct without needing to change at all —
  // it already just reads whatever clientWidth turns out to be.
  const marginLr = layoutSettings?.marginLeftRight ? `${layoutSettings.marginLeftRight}in` : "48px";

  // Extracted to plain variables (rather than inlined once per insertion
  // point) so the two-column templates can each place it at a different
  // spot in the tree — Professional's name box spans both columns above
  // them, Essential's stays inside the main column alongside the sidebar —
  // without duplicating the actual markup. Epic 10 — one shared wrapper
  // (not three separately-positioned data-section="name" elements as
  // before) so Essential's CSS Grid places avatar+name+headline as a
  // single unit, same visual result, cleaner structure. The avatar itself
  // stays hidden by default (template-styles.ts's shared
  // HIDDEN_BY_DEFAULT_CSS rule): Essential's own CSS shows it
  // unconditionally (initials-fallback is a permanent part of that
  // template's design, per Epic 14); minimal/modern/classic only show it
  // once it actually contains a real photo (`:has(img)`), per the
  // "missing-photo graceful collapse" requirement — a template with no
  // photo concept before this epic shouldn't suddenly grow a permanent
  // decorative initials circle just because the field exists.
  const nameBlock = (
    <div className="header-block" data-section="name">
      <div className="avatar" aria-hidden="true">
        {personalDetails.photo?.url && personalDetails.showPhoto ? (
          // This tree also server-renders standalone for PDF export
          // (app/print/resume/page.tsx via Puppeteer), where next/image's
          // optimizer/loader infrastructure isn't available. showPhoto
          // (PRD §5.4/§8.8) — a photo can exist but be hidden for a given
          // target locale without deleting it, same as showDateOfBirth/
          // showMaritalStatus already work; falls through to the same
          // initials/hidden fallback a template with no photo at all uses.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={personalDetails.photo.url} alt="" width={480} height={480} />
        ) : (
          initials(personalDetails.fullName)
        )}
      </div>
      <div className="name-block">
        <h1 dir="auto">{personalDetails.fullName || "Your name"}</h1>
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
      return <EmploymentSection key={key} items={employment} dateFormat={dateFormat} />;
    }
    if (key === "education") {
      return <EducationSection key={key} items={education} dateFormat={dateFormat} />;
    }
    if (key === "skills") {
      return <SkillsSection key={key} items={skills} showLevel={skillsShowLevel} />;
    }
    if (key === "languages") {
      return <LanguagesSection key={key} items={languages} showLevel={languagesShowLevel} />;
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
  }

  const sheet = (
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
      {isTwoColumnTemplate ? (
        <>
          {templateId === "professional" && nameBlock}
          <div className="sidebar-stack" ref={sidebarStackRef}>
            {contactBlock}
            <DetailFieldsSection personalDetails={personalDetails} />
            <LinksListSection items={links} />
            {orderedKeys.filter(isSidebarLoopKey).map(renderLoopSection)}
          </div>
          <div className="main-stack" ref={mainStackRef}>
            {templateId === "essential" && nameBlock}
            {summaryBlock}
            {orderedKeys.filter((key) => !isSidebarLoopKey(key)).map(renderLoopSection)}
          </div>
        </>
      ) : (
        <>
          {nameBlock}
          {contactBlock}
          <DetailFieldsSection personalDetails={personalDetails} />
          <LinksListSection items={links} />
          {summaryBlock}
          {orderedKeys.map(renderLoopSection)}
        </>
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
