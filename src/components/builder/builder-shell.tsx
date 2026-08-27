"use client";

import { useState } from "react";

import { PersonalDetailsForm } from "@/components/builder/personal-details-form";
import { ResumePreview } from "@/components/builder/resume-preview";
import type { PersonalDetailsInput } from "@/lib/validations/resume";

export function BuilderShell({
  initialPersonalDetails,
}: {
  initialPersonalDetails: PersonalDetailsInput;
}) {
  const [personalDetails, setPersonalDetails] = useState(initialPersonalDetails);

  return (
    <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
      <div className="flex-1">
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">Personal details</h1>
        <PersonalDetailsForm
          defaultValues={personalDetails}
          onValuesChange={setPersonalDetails}
        />
      </div>
      <div className="flex-1">
        <ResumePreview personalDetails={personalDetails} />
      </div>
    </main>
  );
}
