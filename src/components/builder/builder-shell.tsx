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
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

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
import { loadDescriptionEditor } from "@/components/builder/load-description-editor";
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

// The base order reconciled against which custom sections currently exist —
// appends new ones, drops stale ones. Kept as a pure derived value rather
// than synced via effect (a setState-in-effect version tripped the hooks
// linter).
export function deriveSectionOrder(baseOrder: string[], customSections: CustomSectionInput[]) {
  const customKeys = customSections.map((section) => `custom:${section.id}`);
  const kept = baseOrder.filter((key) => !key.startsWith("custom:") || customKeys.includes(key));
  // languages is a real always-present built-in section — resumes saved
  // before it existed won't have it in their stored order yet, so append
  // it rather than requiring a migration.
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
  // Optional: a resume created before share expiry existed simply has
  // none, and the dialog renders accordingly.
  initialShareExpiresAt = null,
  initialSharingEnabled,
  initialUpdatedAt,
}: {
  // undefined on the anon-draft /builder route; a real id on the signed-in
  // /builder/[resumeId] route. Provided to descendants via ResumeIdProvider
  // rather than threaded as a prop through each one individually.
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
  initialShareExpiresAt?: string | null;
  initialSharingEnabled: boolean;
  // Stale-write detection — the resume's updatedAt at load time, compared
  // server-side on every save. Null on a brand-new, never-saved draft.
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
  // Spec 0010, AC-3: fetch the editor chunk once the page is idle after
  // mount, so it is usually there before the first click. A failure is
  // shown by the field that needs the editor, not here.
  useEffect(() => {
    const preload = () => void loadDescriptionEditor().catch(() => {});
    if ("requestIdleCallback" in window) {
      const handle = window.requestIdleCallback(preload);
      return () => window.cancelIdleCallback(handle);
    }
    const handle = setTimeout(preload, 0);
    return () => clearTimeout(handle);
  }, []);
  // Paginated preview: once content still doesn't fit one page after
  // compression, browse it page-by-page instead of scrolling one long sheet.
  const [pagerInfo, setPagerInfo] = useState<{
    page: number;
    totalPages: number;
    goToPage: (page: number) => void;
  } | null>(null);

  const sectionOrder = useMemo(
    () => deriveSectionOrder(baseOrder, customSections),
    [baseOrder, customSections],
  );

  // Spec 0010, AC-6: the preview renders a deferred copy of the content, so a
  // keystroke paints the form first and the preview catches up at lower
  // priority. Autosave still reads the live states above, never this copy.
  // Page format and scale stay live: the preview gets the live pageFormat
  // prop, matching previewMaxWidth and useContainerScale.
  const previewContent = useMemo(
    () => ({
      personalDetails,
      links,
      employment,
      education,
      skills,
      skillsShowLevel,
      languages,
      languagesShowLevel,
      customSections,
      sectionOrder,
      templateId,
      accentColor,
      textSettings,
      layoutSettings,
    }),
    [
      personalDetails,
      links,
      employment,
      education,
      skills,
      skillsShowLevel,
      languages,
      languagesShowLevel,
      customSections,
      sectionOrder,
      templateId,
      accentColor,
      textSettings,
      layoutSettings,
    ],
  );
  const deferredPreviewContent = useDeferredValue(previewContent);

  // Query-param-backed rather than plain state, so a reload or a shared
  // /builder?tab=customize link doesn't silently drop back to Edit.
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  // "preview" (mobile-only) is the mode-switcher's third state — below `lg`
  // it shows the preview column instead of edit; at `lg`+ both always show.
  const activeTab =
    tabParam === "customize" ? "customize" : tabParam === "preview" ? "preview" : "edit";

  // Lifted here rather than owned per-section, so one "Collapse all" toggle
  // controls every section at once. Fixed sections (Personal details/Links)
  // use their own literal keys since they're not part of sectionOrder.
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

  // Expands, never collapses — the mobile section-pill nav wants "make
  // sure this is visible," not a toggle.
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

  // Targets match each section's id="section-<key>" wrapper or
  // SortableBlock's scrollAnchorId, kept in the DOM regardless of
  // collapsed state.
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
  // Debounced, unlike accentColor/templateId's direct per-click save —
  // textSettings has a continuous line-height slider that would otherwise
  // fire a save per pixel of drag.
  useAutosave(textSettings, (value, expectedUpdatedAt) =>
    saveTextSettingsAction(value, resumeId, expectedUpdatedAt),
  );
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

  // Same commit path as handleDragEnd's drop, for the mobile ↑/↓
  // fallback SortableBlock renders in place of a drag handle — entry-level
  // lists (employment/education) already get this; top-level sections
  // didn't, forcing mobile users to drag between sections even though
  // reordering within one was already tap-friendly.
  function moveSection(key: string, direction: -1 | 1) {
    const oldIndex = sectionOrder.indexOf(key);
    const newIndex = oldIndex + direction;
    if (oldIndex === -1 || newIndex < 0 || newIndex >= sectionOrder.length) {
      return;
    }
    setBaseOrder(arrayMove(sectionOrder, oldIndex, newIndex));
  }

  // Stable, so the memoised custom section editors skip a keystroke made
  // in another section (spec 0010, AC-11).
  const updateCustomSection = useCallback((id: string, value: CustomSectionInput) => {
    setCustomSections((current) => current.map((section) => (section.id === id ? value : section)));
  }, []);

  const removeCustomSection = useCallback((id: string) => {
    setCustomSections((current) => current.filter((section) => section.id !== id));
  }, []);

  function addCustomSection() {
    setCustomSections((current) => [...current, { id: crypto.randomUUID(), title: "", items: [] }]);
  }

  const exportHref = resumeId ? `/api/resumes/export?resumeId=${resumeId}` : "/api/resumes/export";
  const exportDocxHref = resumeId
    ? `/api/resumes/export-docx?resumeId=${resumeId}`
    : "/api/resumes/export-docx";
  const { pending: exportPending, exportFile } = useExportDownload(labels.exportMessages);
  // Real physical page width, not an arbitrary panel size — must match the
  // exported PDF exactly, or the paginated preview's page count drifts
  // from the real export's (text wrapping is width-dependent).
  const previewMaxWidth = PAGE_FORMAT_WIDTH_PX[layoutSettings.pageFormat ?? "a4"];
  // Display-only scale-to-fit for narrow viewports. previewContentRef
  // always renders at the full physical width so ResumePreview's own
  // pagination math never sees a squeezed container — a real mobile
  // page-count bug this fixes. No-op at `lg`+.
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
        {/* Locks the row to the viewport space below SiteHeader +
        BuilderHeaderBar (7.5rem) so the page itself never scrolls — each
        column scrolls independently instead. lg:flex-none is load-bearing:
        flex-1's flex-basis:0% would otherwise override the explicit
        height, letting the row grow to fit content again. */}
        <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:h-[calc(100dvh_-_7.5rem)] lg:flex-none lg:flex-row lg:gap-12 lg:overflow-hidden">
          {/* min-w-0 resets flex's default min-width:auto so unbroken-enough
          content doesn't blow the row out instead of wrapping. lg:min-h-0
          is the same fix vertically — without it, lg:overflow-y-auto below
          never actually kicks in. */}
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
                      uploadLabels={labels.upload}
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
                      {sectionOrder.map((key, index) => {
                        const collapsed = collapsedSections.has(key);
                        const onToggleCollapsed = () => toggleSectionCollapsed(key);
                        const onMoveUp = () => moveSection(key, -1);
                        const onMoveDown = () => moveSection(key, 1);
                        const canMoveUp = index > 0;
                        const canMoveDown = index < sectionOrder.length - 1;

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
                              onMoveUp={onMoveUp}
                              onMoveDown={onMoveDown}
                              canMoveUp={canMoveUp}
                              canMoveDown={canMoveDown}
                              moveUpLabel={`Move ${labels.experienceTitle} section up`}
                              moveDownLabel={`Move ${labels.experienceTitle} section down`}
                            >
                              <EmploymentForm
                                editorLoadFailedLabel={labels.editorLoadFailed}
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
                              onMoveUp={onMoveUp}
                              onMoveDown={onMoveDown}
                              canMoveUp={canMoveUp}
                              canMoveDown={canMoveDown}
                              moveUpLabel={`Move ${labels.educationTitle} section up`}
                              moveDownLabel={`Move ${labels.educationTitle} section down`}
                            >
                              <EducationForm
                                editorLoadFailedLabel={labels.editorLoadFailed}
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
                              onMoveUp={onMoveUp}
                              onMoveDown={onMoveDown}
                              canMoveUp={canMoveUp}
                              canMoveDown={canMoveDown}
                              moveUpLabel={`Move ${labels.skillsTitle} section up`}
                              moveDownLabel={`Move ${labels.skillsTitle} section down`}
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
                              onMoveUp={onMoveUp}
                              onMoveDown={onMoveDown}
                              canMoveUp={canMoveUp}
                              canMoveDown={canMoveDown}
                              moveUpLabel={`Move ${labels.languagesTitle} section up`}
                              moveDownLabel={`Move ${labels.languagesTitle} section down`}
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
                              onMoveUp={onMoveUp}
                              onMoveDown={onMoveDown}
                              moveUpLabel={`Move ${section.title || labels.customSectionTitle} section up`}
                              moveDownLabel={`Move ${section.title || labels.customSectionTitle} section down`}
                              canMoveUp={canMoveUp}
                              canMoveDown={canMoveDown}
                            >
                              <CustomSectionEditor
                                editorLoadFailedLabel={labels.editorLoadFailed}
                                value={section}
                                onValuesChange={updateCustomSection}
                                onRemove={removeCustomSection}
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

          {/* sticky positioning only holds until this column's shared-row
          container scrolls past it — once the left column's content makes
          the row taller, sticky lets go. This overflow-y-auto region
          doesn't have that failure mode. */}
          <div className="min-w-0 flex-1 lg:block lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pl-2">
            {/* Not tab-gated, unlike the canvas below — Share/Export must
            stay reachable from Edit too, not just Preview. flex-col below
            lg since a three-button row crowds at phone widths. */}
            <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
              <ShareDialog
                labels={labels}
                initialShareId={initialShareId}
                initialShareExpiresAt={initialShareExpiresAt}
                initialSharingEnabled={initialSharingEnabled}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={exportPending === "pdf"}
                  onClick={() => exportFile("pdf", exportHref, "resume")}
                >
                  {exportPending === "pdf" ? labels.exportingPdf : labels.exportPdf}
                </Button>
                {/* DOCX export is per-template — only shown once the
                template has earned supportsDocxExport, rather than
                linking to a route that would 404. */}
                {TEMPLATE_METADATA[templateId].supportsDocxExport && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportPending === "docx"}
                    onClick={() => exportFile("docx", exportDocxHref, "docx")}
                  >
                    {exportPending === "docx" ? labels.exportingDocx : labels.exportDocx}
                  </Button>
                )}
              </div>
            </div>
            {/* The page itself gets .elev-paper's shadow rather than the
            generic elev-1/2 scale. Tab-gated below `lg` (hidden unless
            Preview is active). */}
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
                {/* Always rendered at the true physical width regardless of
                the container's own (possibly narrower) width — previewScale
                shrinks it visually via a CSS transform, which doesn't touch
                layout-box measurements, so pagination math still sees the
                correct physical dimensions. */}
                <div
                  ref={previewContentRef}
                  style={{
                    width: previewMaxWidth,
                    transform: previewScale !== 1 ? `scale(${previewScale})` : undefined,
                    transformOrigin: "top left",
                  }}
                >
                  <ResumePreview
                    {...deferredPreviewContent}
                    pageFormat={layoutSettings.pageFormat ?? "a4"}
                    paginated
                    onPageChange={setPagerInfo}
                    batchMeasure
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
