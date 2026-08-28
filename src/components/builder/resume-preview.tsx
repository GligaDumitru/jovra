import { getTemplateCss } from "@/lib/pdf/template-styles";
import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
  TemplateId,
} from "@/lib/validations/resume";

function dateRange(start: string, end: string, current: boolean) {
  if (!start && !end && !current) {
    return "";
  }
  return `${start || "?"} – ${current ? "Present" : end || "?"}`;
}

function EmploymentSection({ items }: { items: EmploymentEntryInput[] }) {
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
              {dateRange(item.startDate, item.endDate, item.current)}
            </span>
          </div>
          {item.description && <p className="entry-desc">{item.description}</p>}
        </div>
      ))}
    </section>
  );
}

function EducationSection({ items }: { items: EducationEntryInput[] }) {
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
              {dateRange(item.startDate, item.endDate, item.current)}
            </span>
          </div>
          {item.description && <p className="entry-desc">{item.description}</p>}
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
          {item.description && <p className="entry-desc">{item.description}</p>}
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
}: {
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  customSections: CustomSectionInput[];
  sectionOrder: string[];
  templateId: TemplateId;
}) {
  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    ...links.map((link) => link.url),
  ].filter(Boolean);

  const customSectionIds = new Set(customSections.map((section) => section.id));
  const missingCustomKeys = customSections
    .map((section) => `custom:${section.id}`)
    .filter((key) => !sectionOrder.includes(key));
  const orderedKeys = [...sectionOrder, ...missingCustomKeys];

  return (
    <div className="resume-sheet">
      <style>{getTemplateCss(templateId)}</style>
      <h1>{personalDetails.fullName || "Your name"}</h1>
      {personalDetails.headline && <p className="headline">{personalDetails.headline}</p>}
      {contactLine.length > 0 && <p className="contact">{contactLine.join(" · ")}</p>}
      {personalDetails.summary && <p className="summary">{personalDetails.summary}</p>}

      {orderedKeys.map((key) => {
        if (key === "employment") {
          return <EmploymentSection key={key} items={employment} />;
        }
        if (key === "education") {
          return <EducationSection key={key} items={education} />;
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
