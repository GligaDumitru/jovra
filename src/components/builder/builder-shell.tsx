"use client";

import { useState } from "react";

import { saveSectionOrderAction } from "@/app/actions/resume";
import { CustomSectionsForm } from "@/components/builder/custom-sections-form";
import { EducationForm } from "@/components/builder/education-form";
import { EmploymentForm } from "@/components/builder/employment-form";
import { PersonalDetailsForm } from "@/components/builder/personal-details-form";
import { ResumePreview } from "@/components/builder/resume-preview";
import { SkillsForm } from "@/components/builder/skills-form";
import { useAutosave } from "@/lib/resume/use-autosave";
import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
} from "@/lib/validations/resume";

// No reorder UI yet (that lands with drag-and-drop) — the built-in section
// order (employment/education/skills) is whatever was already stored, and
// this just keeps the custom-section tail in sync with which custom
// sections currently exist: append new ones at the end, drop stale ones.
function deriveSectionOrder(baseOrder: string[], customSections: CustomSectionInput[]) {
  const customKeys = customSections.map((section) => `custom:${section.id}`);
  const kept = baseOrder.filter((key) => !key.startsWith("custom:") || customKeys.includes(key));
  const missing = customKeys.filter((key) => !kept.includes(key));
  return [...kept, ...missing];
}

export function BuilderShell({
  initialPersonalDetails,
  initialEmployment,
  initialEducation,
  initialSkills,
  initialCustomSections,
  initialSectionOrder,
}: {
  initialPersonalDetails: PersonalDetailsInput;
  initialEmployment: EmploymentEntryInput[];
  initialEducation: EducationEntryInput[];
  initialSkills: SkillEntryInput[];
  initialCustomSections: CustomSectionInput[];
  initialSectionOrder: string[];
}) {
  const [personalDetails, setPersonalDetails] = useState(initialPersonalDetails);
  const [employment, setEmployment] = useState(initialEmployment);
  const [education, setEducation] = useState(initialEducation);
  const [skills, setSkills] = useState(initialSkills);
  const [customSections, setCustomSections] = useState(initialCustomSections);

  const sectionOrder = deriveSectionOrder(initialSectionOrder, customSections);
  useAutosave(sectionOrder, saveSectionOrderAction);

  return (
    <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
      <div className="flex flex-1 flex-col gap-10">
        <section>
          <h2 className="mb-6 text-xl font-semibold tracking-tight">Personal details</h2>
          <PersonalDetailsForm
            defaultValues={personalDetails}
            onValuesChange={setPersonalDetails}
          />
        </section>
        <section>
          <h2 className="mb-6 text-xl font-semibold tracking-tight">Experience</h2>
          <EmploymentForm defaultValues={employment} onValuesChange={setEmployment} />
        </section>
        <section>
          <h2 className="mb-6 text-xl font-semibold tracking-tight">Education</h2>
          <EducationForm defaultValues={education} onValuesChange={setEducation} />
        </section>
        <section>
          <h2 className="mb-6 text-xl font-semibold tracking-tight">Skills</h2>
          <SkillsForm defaultValues={skills} onValuesChange={setSkills} />
        </section>
        <section>
          <h2 className="mb-6 text-xl font-semibold tracking-tight">Custom sections</h2>
          <CustomSectionsForm
            defaultValues={customSections}
            onValuesChange={setCustomSections}
          />
        </section>
      </div>
      <div className="flex-1 lg:sticky lg:top-8 lg:self-start">
        <ResumePreview
          personalDetails={personalDetails}
          employment={employment}
          education={education}
          skills={skills}
          customSections={customSections}
          sectionOrder={sectionOrder}
        />
      </div>
    </main>
  );
}
