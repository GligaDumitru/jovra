import { cn } from "@/lib/utils";
import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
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

type TemplateStyles = {
  container: string;
  name: string;
  heading: string;
  divider: boolean;
};

const TEMPLATE_STYLES: Record<TemplateId, TemplateStyles> = {
  minimal: {
    container: "",
    name: "text-2xl font-semibold",
    heading: "text-sm font-semibold tracking-wide text-muted-foreground uppercase",
    divider: false,
  },
  modern: {
    container: "",
    name: "text-2xl font-semibold text-primary",
    heading:
      "border-l-2 border-primary pl-2 text-sm font-semibold tracking-wide text-primary uppercase",
    divider: false,
  },
  classic: {
    container: "text-center [&_section]:text-left",
    name: "text-2xl font-semibold tracking-wide uppercase font-serif",
    heading: "text-sm font-semibold tracking-widest text-foreground uppercase font-serif",
    divider: true,
  },
};

function EmploymentSection({
  items,
  styles,
}: {
  items: EmploymentEntryInput[];
  styles: TemplateStyles;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3 className={cn("mb-2", styles.heading)}>Experience</h3>
      <div className="flex flex-col gap-4">
        {items.map((item) => (
          <div key={item.id}>
            <div className="flex items-baseline justify-between gap-4">
              <p className="font-medium">
                {item.title || "Untitled role"}
                {item.company && ` · ${item.company}`}
              </p>
              <p className="shrink-0 text-xs text-muted-foreground">
                {dateRange(item.startDate, item.endDate, item.current)}
              </p>
            </div>
            {item.location && <p className="text-xs text-muted-foreground">{item.location}</p>}
            {item.description && (
              <p className="mt-1 text-sm whitespace-pre-line">{item.description}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function EducationSection({
  items,
  styles,
}: {
  items: EducationEntryInput[];
  styles: TemplateStyles;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3 className={cn("mb-2", styles.heading)}>Education</h3>
      <div className="flex flex-col gap-4">
        {items.map((item) => (
          <div key={item.id}>
            <div className="flex items-baseline justify-between gap-4">
              <p className="font-medium">
                {item.degree || "Untitled program"}
                {item.school && ` · ${item.school}`}
              </p>
              <p className="shrink-0 text-xs text-muted-foreground">
                {dateRange(item.startDate, item.endDate, false)}
              </p>
            </div>
            {item.field && <p className="text-xs text-muted-foreground">{item.field}</p>}
            {item.description && (
              <p className="mt-1 text-sm whitespace-pre-line">{item.description}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function SkillsSection({ items, styles }: { items: SkillEntryInput[]; styles: TemplateStyles }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3 className={cn("mb-2", styles.heading)}>Skills</h3>
      <p className="text-sm">{items.map((item) => item.name).join(" · ")}</p>
    </section>
  );
}

function CustomSection({
  section,
  styles,
}: {
  section: CustomSectionInput;
  styles: TemplateStyles;
}) {
  if (section.items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3 className={cn("mb-2", styles.heading)}>{section.title || "Section"}</h3>
      <div className="flex flex-col gap-4">
        {section.items.map((item) => (
          <div key={item.id}>
            <div className="flex items-baseline justify-between gap-4">
              <p className="font-medium">
                {item.heading || "Untitled"}
                {item.subheading && ` · ${item.subheading}`}
              </p>
              {item.dateRange && (
                <p className="shrink-0 text-xs text-muted-foreground">{item.dateRange}</p>
              )}
            </div>
            {item.description && (
              <p className="mt-1 text-sm whitespace-pre-line">{item.description}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function ResumePreview({
  personalDetails,
  employment,
  education,
  skills,
  customSections,
  sectionOrder,
  templateId,
}: {
  personalDetails: PersonalDetailsInput;
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  customSections: CustomSectionInput[];
  sectionOrder: string[];
  templateId: TemplateId;
}) {
  const styles = TEMPLATE_STYLES[templateId];

  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    personalDetails.website,
  ].filter(Boolean);

  const customSectionIds = new Set(customSections.map((section) => section.id));
  const missingCustomKeys = customSections
    .map((section) => `custom:${section.id}`)
    .filter((key) => !sectionOrder.includes(key));
  const orderedKeys = [...sectionOrder, ...missingCustomKeys];

  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-card p-8 text-card-foreground shadow-sm",
        styles.container,
      )}
    >
      <h2 className={styles.name}>{personalDetails.fullName || "Your name"}</h2>
      {personalDetails.headline && (
        <p className="text-muted-foreground">{personalDetails.headline}</p>
      )}
      {contactLine.length > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">{contactLine.join(" · ")}</p>
      )}
      {personalDetails.summary && (
        <p className="mt-4 text-sm whitespace-pre-line">{personalDetails.summary}</p>
      )}

      <div
        className={cn("mt-6 flex flex-col gap-6", styles.divider && "divide-y *:pt-6 first:*:pt-0")}
      >
        {orderedKeys.map((key) => {
          if (key === "employment") {
            return <EmploymentSection key={key} items={employment} styles={styles} />;
          }
          if (key === "education") {
            return <EducationSection key={key} items={education} styles={styles} />;
          }
          if (key === "skills") {
            return <SkillsSection key={key} items={skills} styles={styles} />;
          }
          if (key.startsWith("custom:")) {
            const id = key.slice("custom:".length);
            if (!customSectionIds.has(id)) {
              return null;
            }
            const section = customSections.find((candidate) => candidate.id === id);
            return section ? <CustomSection key={key} section={section} styles={styles} /> : null;
          }
          return null;
        })}
      </div>
    </div>
  );
}
