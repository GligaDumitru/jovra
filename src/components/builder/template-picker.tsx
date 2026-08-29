"use client";

import { saveTemplateAction } from "@/app/actions/resume";
import { ResumePreview } from "@/components/builder/resume-preview";
import { cn } from "@/lib/utils";
import { TEMPLATE_IDS, type TemplateId } from "@/lib/validations/resume";

const SAMPLE_DATA = {
  personalDetails: {
    fullName: "Jordan Rivera",
    headline: "Product Designer",
    email: "jordan@example.com",
    phone: "",
    location: "Remote",
    summary: "",
    locale: "" as const,
    dateOfBirth: "",
    showDateOfBirth: false,
    maritalStatus: "",
    showMaritalStatus: false,
  },
  links: [],
  employment: [
    {
      id: "sample-1",
      company: "Acme Co",
      title: "Designer",
      location: "",
      startDate: "2022",
      endDate: "",
      current: true,
      description: "",
    },
  ],
  education: [],
  skills: [{ id: "sample-1", name: "Figma" }],
  customSections: [],
  sectionOrder: ["employment", "education", "skills"],
};

const TEMPLATE_LABELS: Record<TemplateId, string> = {
  minimal: "Minimal",
  modern: "Modern",
  classic: "Classic",
};

export function TemplatePicker({
  value,
  onValueChange,
}: {
  value: TemplateId;
  onValueChange: (value: TemplateId) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-4">
      {TEMPLATE_IDS.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            onValueChange(id);
            void saveTemplateAction(id);
          }}
          className={cn(
            "flex flex-col gap-2 rounded-lg border-2 p-2 text-left transition-colors",
            value === id ? "border-primary" : "border-transparent hover:border-border",
          )}
        >
          <div className="h-28 w-full overflow-hidden rounded-md border border-border bg-background">
            <div className="w-[310%] origin-top-left scale-[0.32]">
              <ResumePreview {...SAMPLE_DATA} templateId={id} />
            </div>
          </div>
          <span className="text-sm font-medium">{TEMPLATE_LABELS[id]}</span>
        </button>
      ))}
    </div>
  );
}
