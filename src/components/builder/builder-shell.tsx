"use client";

import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import Link from "next/link";
import { useState } from "react";

import { saveCustomSectionsAction, saveSectionOrderAction } from "@/app/actions/resume";
import { AiFeedbackPanel } from "@/components/builder/ai-feedback-panel";
import { CustomSectionEditor } from "@/components/builder/custom-section-editor";
import { EducationForm } from "@/components/builder/education-form";
import { EmploymentForm } from "@/components/builder/employment-form";
import { KeywordGapPanel } from "@/components/builder/keyword-gap-panel";
import { LinksForm } from "@/components/builder/links-form";
import { PersonalDetailsForm } from "@/components/builder/personal-details-form";
import { RecentlyDeletedPanel } from "@/components/builder/recently-deleted-panel";
import { ResumePreview } from "@/components/builder/resume-preview";
import { ShareToggle } from "@/components/builder/share-toggle";
import { SkillsForm } from "@/components/builder/skills-form";
import { SortableBlock } from "@/components/builder/sortable-block";
import { TemplatePicker } from "@/components/builder/template-picker";
import { Button } from "@/components/ui/button";
import { useAutosave } from "@/lib/resume/use-autosave";
import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
  TemplateId,
} from "@/lib/validations/resume";

// The base order (built-in sections + custom sections the user has manually
// dragged) reconciled against which custom sections currently exist —
// appends new ones at the end, drops stale ones. Kept as a pure derived
// value rather than synced via effect (see the git history on this file for
// why: a setState-in-effect version of this tripped the hooks linter).
function deriveSectionOrder(baseOrder: string[], customSections: CustomSectionInput[]) {
  const customKeys = customSections.map((section) => `custom:${section.id}`);
  const kept = baseOrder.filter((key) => !key.startsWith("custom:") || customKeys.includes(key));
  const missing = customKeys.filter((key) => !kept.includes(key));
  return [...kept, ...missing];
}

export function BuilderShell({
  initialPersonalDetails,
  initialLinks,
  initialEmployment,
  initialEducation,
  initialSkills,
  initialCustomSections,
  initialSectionOrder,
  initialTemplateId,
  initialShareId,
  initialSharingEnabled,
}: {
  initialPersonalDetails: PersonalDetailsInput;
  initialLinks: LinkEntryInput[];
  initialEmployment: EmploymentEntryInput[];
  initialEducation: EducationEntryInput[];
  initialSkills: SkillEntryInput[];
  initialCustomSections: CustomSectionInput[];
  initialSectionOrder: string[];
  initialTemplateId: TemplateId;
  initialShareId: string | null;
  initialSharingEnabled: boolean;
}) {
  const [personalDetails, setPersonalDetails] = useState(initialPersonalDetails);
  const [links, setLinks] = useState(initialLinks);
  const [employment, setEmployment] = useState(initialEmployment);
  const [education, setEducation] = useState(initialEducation);
  const [skills, setSkills] = useState(initialSkills);
  const [customSections, setCustomSections] = useState(initialCustomSections);
  const [baseOrder, setBaseOrder] = useState(initialSectionOrder);
  const [templateId, setTemplateId] = useState(initialTemplateId);
  // Non-blocking "your resume is now 2 pages" indicator (PRD §6.9) — one
  // page is a strong best practice, not a hard rule, so this only ever
  // informs, never gates saving/exporting.
  const [overflowingPage, setOverflowingPage] = useState(false);

  const sectionOrder = deriveSectionOrder(baseOrder, customSections);
  useAutosave(sectionOrder, saveSectionOrderAction);
  useAutosave(customSections, saveCustomSectionsAction);

  // KeyboardSensor gives section reordering a non-drag path — Tab to the
  // drag handle, Space to pick up, arrow keys to move, Space again to drop.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }
    const oldIndex = sectionOrder.indexOf(String(active.id));
    const newIndex = sectionOrder.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) {
      return;
    }
    setBaseOrder(arrayMove(sectionOrder, oldIndex, newIndex));
  }

  function updateCustomSection(id: string, value: CustomSectionInput) {
    setCustomSections((current) => current.map((section) => (section.id === id ? value : section)));
  }

  function removeCustomSection(id: string) {
    setCustomSections((current) => current.filter((section) => section.id !== id));
  }

  function addCustomSection() {
    setCustomSections((current) => [...current, { id: crypto.randomUUID(), title: "", items: [] }]);
  }

  return (
    <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
      {/* min-w-0: flex items default to min-width:auto, so unbroken-enough
          content (a very long summary/description with no natural wrap
          points nearby) can blow the whole row out horizontally instead of
          wrapping inside its column — this resets that to the normal,
          expected wrapping behavior. */}
      <div className="flex min-w-0 flex-1 flex-col gap-10">
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<Link href="/builder/cover-letter">Cover letter</Link>}
          />
        </div>
        <section>
          <h2 className="mb-6 text-xl font-semibold tracking-tight">Template</h2>
          <TemplatePicker value={templateId} onValueChange={setTemplateId} />
        </section>
        <section>
          <h2 className="mb-6 text-xl font-semibold tracking-tight">Personal details</h2>
          <PersonalDetailsForm
            defaultValues={personalDetails}
            onValuesChange={setPersonalDetails}
          />
        </section>
        <section>
          <h2 className="mb-6 text-xl font-semibold tracking-tight">Links</h2>
          <LinksForm defaultValues={links} onValuesChange={setLinks} />
        </section>

        <DndContext
          id="builder-section-order"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={sectionOrder} strategy={verticalListSortingStrategy}>
            <div className="flex flex-col gap-10">
              {sectionOrder.map((key) => {
                if (key === "employment") {
                  return (
                    <SortableBlock key={key} id={key} title="Experience">
                      <EmploymentForm defaultValues={employment} onValuesChange={setEmployment} />
                    </SortableBlock>
                  );
                }
                if (key === "education") {
                  return (
                    <SortableBlock key={key} id={key} title="Education">
                      <EducationForm defaultValues={education} onValuesChange={setEducation} />
                    </SortableBlock>
                  );
                }
                if (key === "skills") {
                  return (
                    <SortableBlock key={key} id={key} title="Skills">
                      <SkillsForm defaultValues={skills} onValuesChange={setSkills} />
                    </SortableBlock>
                  );
                }
                if (key.startsWith("custom:")) {
                  const id = key.slice("custom:".length);
                  const section = customSections.find((candidate) => candidate.id === id);
                  if (!section) {
                    return null;
                  }
                  return (
                    <SortableBlock key={key} id={key} title="Custom section">
                      <CustomSectionEditor
                        value={section}
                        onValuesChange={(value) => updateCustomSection(id, value)}
                        onRemove={() => removeCustomSection(id)}
                      />
                    </SortableBlock>
                  );
                }
                return null;
              })}
            </div>
          </SortableContext>
        </DndContext>

        <Button type="button" variant="outline" onClick={addCustomSection}>
          Add custom section
        </Button>
        <RecentlyDeletedPanel />
      </div>

      <div className="min-w-0 flex-1 lg:sticky lg:top-8 lg:self-start">
        <div className="mb-4 flex items-center justify-between gap-4">
          <ShareToggle
            initialShareId={initialShareId}
            initialSharingEnabled={initialSharingEnabled}
          />
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={
              <a href="/api/resumes/export" download>
                Export PDF
              </a>
            }
          />
        </div>
        <div className="rounded-lg border border-border bg-card text-card-foreground shadow-sm">
          <ResumePreview
            personalDetails={personalDetails}
            links={links}
            employment={employment}
            education={education}
            skills={skills}
            customSections={customSections}
            sectionOrder={sectionOrder}
            templateId={templateId}
            onFitChange={({ overflowing }) => setOverflowingPage(overflowing)}
          />
        </div>
        {overflowingPage && (
          <p className="mt-2 text-xs text-muted-foreground">
            Your resume is now 2 pages — that&apos;s fine for senior or academic roles, but consider
            trimming if you&apos;re aiming for one page.
          </p>
        )}
        <div className="mt-4 flex flex-col gap-4">
          <AiFeedbackPanel />
          <KeywordGapPanel />
        </div>
      </div>
    </main>
  );
}
