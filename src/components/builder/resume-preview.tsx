import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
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
      <h3 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        Experience
      </h3>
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

function EducationSection({ items }: { items: EducationEntryInput[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        Education
      </h3>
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

function SkillsSection({ items }: { items: SkillEntryInput[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        Skills
      </h3>
      <p className="text-sm">{items.map((item) => item.name).join(" · ")}</p>
    </section>
  );
}

function CustomSection({ section }: { section: CustomSectionInput }) {
  if (section.items.length === 0) {
    return null;
  }

  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        {section.title || "Section"}
      </h3>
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
}: {
  personalDetails: PersonalDetailsInput;
  employment: EmploymentEntryInput[];
  education: EducationEntryInput[];
  skills: SkillEntryInput[];
  customSections: CustomSectionInput[];
  sectionOrder: string[];
}) {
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
    <div className="rounded-lg border border-border bg-card p-8 text-card-foreground shadow-sm">
      <h2 className="text-2xl font-semibold">{personalDetails.fullName || "Your name"}</h2>
      {personalDetails.headline && (
        <p className="text-muted-foreground">{personalDetails.headline}</p>
      )}
      {contactLine.length > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">{contactLine.join(" · ")}</p>
      )}
      {personalDetails.summary && (
        <p className="mt-4 text-sm whitespace-pre-line">{personalDetails.summary}</p>
      )}

      <div className="mt-6 flex flex-col gap-6">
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
    </div>
  );
}
