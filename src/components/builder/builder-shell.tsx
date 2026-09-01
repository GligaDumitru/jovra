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
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import {
  saveCustomSectionsAction,
  saveLayoutSettingsAction,
  saveSectionOrderAction,
  saveTextSettingsAction,
} from "@/app/actions/resume";
import { AiToolsFab } from "@/components/builder/ai-tools-fab";
import { BuilderHeaderBar } from "@/components/builder/builder-header-bar";
import { CollapsibleSection } from "@/components/builder/collapsible-section";
import { CustomSectionEditor } from "@/components/builder/custom-section-editor";
import { CustomizePanel } from "@/components/builder/customize-panel";
import { EducationForm } from "@/components/builder/education-form";
import { EmploymentForm } from "@/components/builder/employment-form";
import { LanguagesForm } from "@/components/builder/languages-form";
import { LinksForm } from "@/components/builder/links-form";
import { MobileSectionNav } from "@/components/builder/mobile-section-nav";
import { PersonalDetailsForm } from "@/components/builder/personal-details-form";
import { RecentlyDeletedPanel } from "@/components/builder/recently-deleted-panel";
import { ResumePager } from "@/components/builder/resume-pager";
import { ResumePreview } from "@/components/builder/resume-preview";
import { ShareDialog } from "@/components/builder/share-dialog";
import { SkillsForm } from "@/components/builder/skills-form";
import { SortableBlock } from "@/components/builder/sortable-block";
import { Button } from "@/components/ui/button";
import { PAGE_FORMAT_WIDTH_PX } from "@/lib/pdf/page-dimensions";
import { useContainerScale } from "@/lib/pdf/use-container-scale";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { ResumeIdProvider } from "@/lib/resume/resume-id-context";
import { ResumeUpdatedAtProvider } from "@/lib/resume/resume-updated-at-context";
import { TEMPLATE_METADATA } from "@/lib/resume/template-metadata";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useExportDownload } from "@/lib/resume/use-export-download";
import { cn } from "@/lib/utils";
import type {
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  LanguageEntryInput,
  LayoutSettingsInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
  TemplateId,
  TextSettingsInput,
} from "@/lib/validations/resume";

// The base order (built-in sections + custom sections the user has manually
// dragged) reconciled against which custom sections currently exist —
// appends new ones at the end, drops stale ones. Kept as a pure derived
// value rather than synced via effect (see the git history on this file for
// why: a setState-in-effect version of this tripped the hooks linter).

export function deriveSectionOrder(baseOrder: string[], customSections: CustomSectionInput[]) {
  const customKeys = customSections.map((section) => `custom:${section.id}`);
  const kept = baseOrder.filter((key) => !key.startsWith("custom:") || customKeys.includes(key));
  // "languages" (Epic 14) is a real always-present built-in section, same
  // as employment/education/skills — shown in the edit form even before
  // the resume has any language entries. Existing resumes saved before
  // this field existed won't have it in their stored order yet; append it
  // rather than requiring a migration script.
  const withLanguages = kept.includes("languages") ? kept : [...kept, "languages"];
  const missing = customKeys.filter((key) => !withLanguages.includes(key));
  return [...withLanguages, ...missing];
}

export function BuilderShell({
  resumeId,
  labels,
  initialName,
  initialPersonalDetails,
  initialLinks,
  initialEmployment,
  initialEducation,
  initialSkills,
  initialSkillsShowLevel,
  initialLanguages,
  initialLanguagesShowLevel,
  initialCustomSections,
  initialSectionOrder,
  initialTemplateId,
  initialAccentColor,
  initialTextSettings,
  initialLayoutSettings,
  initialShareId,
  initialSharingEnabled,
  initialUpdatedAt,
}: {
  // Epic 7 — undefined on the legacy anon-draft /builder route (single
  // document, identity resolved from the anon cookie alone); a real id on
  // the signed-in /builder/[resumeId] route. Provided to every descendant
  // via ResumeIdProvider below rather than threaded as a prop through each
  // one individually.
  resumeId?: string;
  initialName: string;
  initialPersonalDetails: PersonalDetailsInput;
  initialLinks: LinkEntryInput[];
  initialEmployment: EmploymentEntryInput[];
  initialEducation: EducationEntryInput[];
  initialSkills: SkillEntryInput[];
  initialSkillsShowLevel: boolean;
  initialLanguages: LanguageEntryInput[];
  initialLanguagesShowLevel: boolean;
  initialCustomSections: CustomSectionInput[];
  initialSectionOrder: string[];
  initialTemplateId: TemplateId;
  initialAccentColor: string | null;
  initialTextSettings: TextSettingsInput;
  initialLayoutSettings: LayoutSettingsInput;
  initialShareId: string | null;
  initialSharingEnabled: boolean;
  // Stale-write detection (PRD §6.11) — the resume's own timestamps.updatedAt
  // at load time, held in ResumeUpdatedAtProvider's ref below and compared
  // server-side on every save (see saveResumeSection). null on a brand-new
  // anon draft that's never been saved yet.
  initialUpdatedAt: string | null;
  labels: BuilderLabels;
}) {
  const [personalDetails, setPersonalDetails] = useState(initialPersonalDetails);
  const [links, setLinks] = useState(initialLinks);
  const [employment, setEmployment] = useState(initialEmployment);
  const [education, setEducation] = useState(initialEducation);
  const [skills, setSkills] = useState(initialSkills);
  const [skillsShowLevel, setSkillsShowLevel] = useState(initialSkillsShowLevel);
  const [languages, setLanguages] = useState(initialLanguages);
  const [languagesShowLevel, setLanguagesShowLevel] = useState(initialLanguagesShowLevel);
  const [customSections, setCustomSections] = useState(initialCustomSections);
  const [baseOrder, setBaseOrder] = useState(initialSectionOrder);
  const [templateId, setTemplateId] = useState(initialTemplateId);
  const [accentColor, setAccentColor] = useState(initialAccentColor);
  const [textSettings, setTextSettings] = useState(initialTextSettings);
  const [layoutSettings, setLayoutSettings] = useState(initialLayoutSettings);
  // True paginated preview (Epic 13) — layered on top of Epic 5's
  // compression: once content still doesn't fit one page after
  // compressing, browse it page-by-page (resume.io-style) instead of
  // scrolling one long sheet. Supersedes the old "your resume is now 2
  // pages" text banner, which this pager now communicates visually
  // instead.
  const [pagerInfo, setPagerInfo] = useState<{
    page: number;
    totalPages: number;
    goToPage: (page: number) => void;
  } | null>(null);

  const sectionOrder = deriveSectionOrder(baseOrder, customSections);

  // Edit/Customize tab (Epic 15), query-param-backed rather than plain
  // component state — a reload or a shared /builder?tab=customize link
  // shouldn't silently drop back to Edit. The right column (preview) is
  // unaffected by this either way; only the left column's content swaps.
  // Customize renders CustomizePanel (Epic 8) — Template & Colors (8a),
  // Text (8b), and Layout (8c) are all real now.
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  // "preview" (mobile-only, see builder-header-bar.tsx's matching comment)
  // is the mode-switcher's third state — below `lg`, the column-visibility
  // classes on the two columns further down treat it as "show the preview
  // column instead of the edit column"; at `lg`+ both columns always show
  // together regardless of this value.
  const activeTab =
    tabParam === "customize" ? "customize" : tabParam === "preview" ? "preview" : "edit";

  // Collapse state (Epic 16b), lifted here rather than owned per-section —
  // that's what lets a single "Collapse all" toggle control every section
  // at once. Fixed sections (Personal details/Links) use their own literal
  // keys since they're not part of sectionOrder; reorderable ones share
  // theirs with sectionOrder's own keys. Template moved to the Customize
  // tab (Epic 8a) — it's no longer one of these Edit-tab sections at all.
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const allSectionKeys = ["personal-details", "links", ...sectionOrder];
  const allCollapsed = allSectionKeys.every((key) => collapsedSections.has(key));

  function toggleSectionCollapsed(key: string) {
    setCollapsedSections((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function toggleAllCollapsed() {
    setCollapsedSections(allCollapsed ? new Set() : new Set(allSectionKeys));
  }

  // Expands (never collapses) — the mobile section-pill nav below always
  // wants "make sure this is visible," not a toggle; toggling would
  // collapse an already-open section out from under someone who just
  // tapped its own pill.
  function expandSection(key: string) {
    setCollapsedSections((current) => {
      if (!current.has(key)) {
        return current;
      }
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  }

  // MobileSectionNav's targets — each id matches the `id="section-<key>"`
  // wrapper below (Personal details/Links) or SortableBlock's own
  // `scrollAnchorId` prop (the reorderable sections), so the header row is
  // always in the DOM to scroll to regardless of collapsed state.
  function jumpToSection(key: string) {
    expandSection(key);
    document
      .getElementById(`section-${key}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const mobileNavSections = [
    { key: "personal-details", label: labels.personalDetailsTitle },
    { key: "links", label: labels.linksTitle },
    ...sectionOrder.map((key) => {
      if (key === "employment") {
        return { key, label: labels.experienceTitle };
      }
      if (key === "education") {
        return { key, label: labels.educationTitle };
      }
      if (key === "skills") {
        return { key, label: labels.skillsTitle };
      }
      if (key === "languages") {
        return { key, label: labels.languagesTitle };
      }
      const id = key.slice("custom:".length);
      const section = customSections.find((candidate) => candidate.id === id);
      return { key, label: section?.title || labels.customSectionTitle };
    }),
  ];
  useAutosave(sectionOrder, (value, expectedUpdatedAt) =>
    saveSectionOrderAction(value, resumeId, expectedUpdatedAt),
  );
  useAutosave(customSections, (value, expectedUpdatedAt) =>
    saveCustomSectionsAction(value, resumeId, expectedUpdatedAt),
  );
  // Debounced, unlike accentColor/templateId's direct per-click save
  // (TemplatePicker) — textSettings includes a continuous line-height
  // slider, which would otherwise fire a save per pixel of drag.
  useAutosave(textSettings, (value, expectedUpdatedAt) =>
    saveTextSettingsAction(value, resumeId, expectedUpdatedAt),
  );
  // Debounced too, for consistency with the rest of this file's numeric
  // fields, even though layoutSettings' own controls are plain number
  // inputs rather than a slider.
  useAutosave(layoutSettings, (value, expectedUpdatedAt) =>
    saveLayoutSettingsAction(value, resumeId, expectedUpdatedAt),
  );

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

  const exportHref = resumeId ? `/api/resumes/export?resumeId=${resumeId}` : "/api/resumes/export";
  const exportDocxHref = resumeId
    ? `/api/resumes/export-docx?resumeId=${resumeId}`
    : "/api/resumes/export-docx";
  const { pending: exportPending, exportFile } = useExportDownload();
  // Real physical page width (page-dimensions.ts), not an arbitrary
  // design-panel size — this preview and the actual exported PDF must
  // render .resume-sheet at the exact same width, or the paginated
  // preview's page count silently drifts from the real export's (text
  // wrapping is fundamentally width-dependent; confirmed directly, not
  // assumed — see that file's own comment).
  const previewMaxWidth = PAGE_FORMAT_WIDTH_PX[layoutSettings.pageFormat ?? "a4"];
  // Display-only scale-to-fit for narrow (mobile/tablet) viewports — see
  // use-container-scale.ts's own comment. `previewContainerRef` is the
  // flexible-width card; `previewContentRef` always renders at the full
  // physical page width regardless of viewport, so ResumePreview's own
  // pagination math never sees a squeezed container (that was a real,
  // mobile-only page-count-parity bug this fixes, not just cosmetic).
  // Reduces to a no-op at `lg`+ (scale caps at 1 the moment the container
  // is at least as wide as the page), so desktop is unaffected.
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewContentRef = useRef<HTMLDivElement | null>(null);
  const { scale: previewScale, scaledHeight: previewScaledHeight } = useContainerScale(
    previewContainerRef,
    previewContentRef,
    layoutSettings.pageFormat ?? "a4",
  );

  return (
    <ResumeIdProvider resumeId={resumeId}>
      <ResumeUpdatedAtProvider initialUpdatedAt={initialUpdatedAt}>
        <BuilderHeaderBar
          labels={labels}
          initialName={initialName}
          allCollapsed={allCollapsed}
          onToggleAllCollapsed={toggleAllCollapsed}
        />
        {/* lg:h-[calc(100dvh_-_7.5rem)] lg:overflow-hidden: locks the row to
      exactly the viewport space below SiteHeader (h-16 = 4rem) +
      BuilderHeaderBar (h-14 = 3.5rem, together 7.5rem) so the *page*
      never scrolls — each column below scrolls independently instead.
      Below lg, the two columns are no longer both permanently stacked —
      the mode-switcher (Edit/Preview/Customize, see activeTab above) now
      shows exactly one at a time via each column's own `hidden`/`flex`
      or `hidden`/`block` classes below, so two independent panes never
      need to coexist on one phone screen. Underscores, not spaces, inside
      the arbitrary value: Tailwind's bracket syntax requires them (a
      literal space would be parsed as ending the class), and calc()'s
      +/- operators are invalid CSS without whitespace on both sides
      either way. lg:flex-none is load-bearing, not cosmetic: flex-1 sets
      flex-basis:0%, which overrides an explicit height for sizing
      purposes on a flex container's main axis (body here is flex-col) —
      with flex-1 still active, the explicit height above is silently
      ignored and main just grows to fit its content again, the exact bug
      this is fixing. Confirmed by testing both ways directly, not
      assumed from CSS spec-reading alone. */}
        <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:h-[calc(100dvh_-_7.5rem)] lg:flex-none lg:flex-row lg:gap-12 lg:overflow-hidden">
          {/* min-w-0: flex items default to min-width:auto, so unbroken-enough
          content (a very long summary/description with no natural wrap
          points nearby) can blow the whole row out horizontally instead of
          wrapping inside its column — this resets that to the normal,
          expected wrapping behavior. lg:min-h-0 is the same fix on the
          vertical axis: without it, a flex child won't shrink below its
          content's height, so lg:overflow-y-auto below would never
          actually kick in — the column would just grow past the row's
          bounded height instead of scrolling internally. */}
          <div
            className={cn(
              "min-w-0 flex-1 flex-col gap-(--rhythm-lg) lg:flex lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-2",
              activeTab === "preview" ? "hidden" : "flex",
            )}
          >
            {activeTab === "edit" && (
              <MobileSectionNav sections={mobileNavSections} onSelect={jumpToSection} />
            )}
            {activeTab === "customize" && (
              <CustomizePanel
                templateId={templateId}
                onTemplateChange={setTemplateId}
                accentColor={accentColor}
                onAccentColorChange={setAccentColor}
                textSettings={textSettings}
                onTextSettingsChange={setTextSettings}
                layoutSettings={layoutSettings}
                onLayoutSettingsChange={setLayoutSettings}
              />
            )}
            {activeTab === "edit" && (
              <>
                <div id="section-personal-details">
                  <CollapsibleSection
                    title={labels.personalDetailsTitle}
                    description={labels.personalDetailsDescription}
                    collapsed={collapsedSections.has("personal-details")}
                    onToggleCollapsed={() => toggleSectionCollapsed("personal-details")}
                  >
                    <PersonalDetailsForm
                      defaultValues={personalDetails}
                      onValuesChange={setPersonalDetails}
                    />
                  </CollapsibleSection>
                </div>
                <div id="section-links">
                  <CollapsibleSection
                    title={labels.linksTitle}
                    description={labels.linksDescription}
                    collapsed={collapsedSections.has("links")}
                    onToggleCollapsed={() => toggleSectionCollapsed("links")}
                  >
                    <LinksForm defaultValues={links} onValuesChange={setLinks} />
                  </CollapsibleSection>
                </div>

                <DndContext
                  id="builder-section-order"
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext items={sectionOrder} strategy={verticalListSortingStrategy}>
                    <div className="flex flex-col gap-(--rhythm-lg)">
                      {sectionOrder.map((key) => {
                        const collapsed = collapsedSections.has(key);
                        const onToggleCollapsed = () => toggleSectionCollapsed(key);

                        if (key === "employment") {
                          return (
                            <SortableBlock
                              key={key}
                              id={key}
                              scrollAnchorId={`section-${key}`}
                              title={labels.experienceTitle}
                              description={labels.experienceDescription}
                              collapsed={collapsed}
                              onToggleCollapsed={onToggleCollapsed}
                            >
                              <EmploymentForm
                                defaultValues={employment}
                                onValuesChange={setEmployment}
                              />
                            </SortableBlock>
                          );
                        }
                        if (key === "education") {
                          return (
                            <SortableBlock
                              key={key}
                              id={key}
                              scrollAnchorId={`section-${key}`}
                              title={labels.educationTitle}
                              description={labels.educationDescription}
                              collapsed={collapsed}
                              onToggleCollapsed={onToggleCollapsed}
                            >
                              <EducationForm
                                defaultValues={education}
                                onValuesChange={setEducation}
                              />
                            </SortableBlock>
                          );
                        }
                        if (key === "skills") {
                          return (
                            <SortableBlock
                              key={key}
                              id={key}
                              scrollAnchorId={`section-${key}`}
                              title={labels.skillsTitle}
                              description={labels.skillsDescription}
                              collapsed={collapsed}
                              onToggleCollapsed={onToggleCollapsed}
                            >
                              <SkillsForm
                                defaultValues={skills}
                                showLevel={skillsShowLevel}
                                onShowLevelChange={setSkillsShowLevel}
                                onValuesChange={setSkills}
                              />
                            </SortableBlock>
                          );
                        }
                        if (key === "languages") {
                          return (
                            <SortableBlock
                              key={key}
                              id={key}
                              scrollAnchorId={`section-${key}`}
                              title={labels.languagesTitle}
                              description={labels.languagesDescription}
                              collapsed={collapsed}
                              onToggleCollapsed={onToggleCollapsed}
                            >
                              <LanguagesForm
                                defaultValues={languages}
                                showLevel={languagesShowLevel}
                                onShowLevelChange={setLanguagesShowLevel}
                                onValuesChange={setLanguages}
                              />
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
                            <SortableBlock
                              key={key}
                              id={key}
                              scrollAnchorId={`section-${key}`}
                              title={labels.customSectionTitle}
                              collapsed={collapsed}
                              onToggleCollapsed={onToggleCollapsed}
                            >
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
                  {labels.addCustomSection}
                </Button>
                <RecentlyDeletedPanel />
              </>
            )}
          </div>

          {/* Replaces the old lg:sticky lg:top-8 lg:self-start: sticky only
          holds until this column's shared-row container scrolls past it,
          which happens the moment the left column's content (many more,
          taller sections) makes the row taller than the left column's own
          height — at that point sticky just lets go and this column
          scrolls with the page after all. A genuinely independent
          overflow-y-auto region doesn't have that failure mode. */}
          <div className="min-w-0 flex-1 lg:block lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pl-2">
            {/* Deliberately NOT tab-gated, unlike the canvas below — Share/
            Export/DOCX must stay reachable from the Edit tab too, not only
            once a mobile user switches to Preview (this lived inside the
            same tab-hidden wrapper as the canvas at first and made Export
            unreachable from Edit below `lg`; caught by a real E2E test
            against a real mobile viewport, not a hypothetical). flex-col
            below lg (Share full-width, Export buttons in their own row) —
            a lg:flex-row justify-between three-button row crowds badly at
            phone widths; unchanged at lg+. */}
            <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
              <ShareDialog
                labels={labels}
                initialShareId={initialShareId}
                initialSharingEnabled={initialSharingEnabled}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={exportPending === "pdf"}
                  onClick={() => exportFile("pdf", exportHref, labels.exportFailed)}
                >
                  {exportPending === "pdf" ? labels.exportingPdf : labels.exportPdf}
                </Button>
                {/* Epic 11 — DOCX export is per-template, not universal (see
              template-metadata.ts's own comment on why): only shown once
              the selected template has actually earned supportsDocxExport,
              rather than linking to a route that would just 404. */}
                {TEMPLATE_METADATA[templateId].supportsDocxExport && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportPending === "docx"}
                    onClick={() => exportFile("docx", exportDocxHref, labels.exportFailed)}
                  >
                    {exportPending === "docx" ? labels.exportingDocx : labels.exportDocx}
                  </Button>
                )}
              </div>
            </div>
            {/* --canvas surface the paper page sits on, per the Resume Builder
          screen spec (docs/restyle-backlog.md, Epic 6) — the page itself
          gets .elev-paper's exact shadow value rather than the generic
          elev-1/2 scale. Tab-gated below `lg` (hidden unless Preview is
          active) — always visible at `lg`+, unchanged. */}
            <div
              className={cn(
                "rounded-canvas bg-canvas p-4 lg:block",
                activeTab === "preview" ? "block" : "hidden",
              )}
            >
              <div
                ref={previewContainerRef}
                className="elev-paper relative mx-auto overflow-hidden rounded-md bg-card text-card-foreground"
                style={{ maxWidth: previewMaxWidth, height: previewScaledHeight ?? undefined }}
              >
                {/* Always rendered at the true physical page width
                (previewMaxWidth), regardless of previewContainerRef's own
                (possibly much narrower, mobile) width — previewScale below
                visually shrinks this whole block to fit via a CSS
                transform, which doesn't touch layout-box measurements
                (clientWidth/scrollHeight), so ResumePreview's own
                pagination math still measures the untouched, correct
                physical dimensions. See use-container-scale.ts. */}
                <div
                  ref={previewContentRef}
                  style={{
                    width: previewMaxWidth,
                    transform: previewScale !== 1 ? `scale(${previewScale})` : undefined,
                    transformOrigin: "top left",
                  }}
                >
                  <ResumePreview
                    personalDetails={personalDetails}
                    links={links}
                    employment={employment}
                    education={education}
                    skills={skills}
                    skillsShowLevel={skillsShowLevel}
                    languages={languages}
                    languagesShowLevel={languagesShowLevel}
                    customSections={customSections}
                    sectionOrder={sectionOrder}
                    templateId={templateId}
                    accentColor={accentColor}
                    textSettings={textSettings}
                    layoutSettings={layoutSettings}
                    paginated
                    onPageChange={setPagerInfo}
                  />
                  <ResumePager
                    page={pagerInfo?.page ?? 0}
                    totalPages={pagerInfo?.totalPages ?? 1}
                    onNavigate={(page) => pagerInfo?.goToPage(page)}
                  />
                </div>
              </div>
            </div>
          </div>
          <AiToolsFab />
        </main>
      </ResumeUpdatedAtProvider>
    </ResumeIdProvider>
  );
}
