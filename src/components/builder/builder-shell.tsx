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
import {
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  saveAccentColorAction,
  saveCustomSectionsAction,
  saveDocumentLanguageAction,
  saveEducationAction,
  saveEmploymentAction,
  saveLanguagesAction,
  saveLanguagesShowLevelAction,
  saveLayoutSettingsAction,
  saveLinksAction,
  savePersonalDetailsAction,
  saveSectionOrderAction,
  saveSkillsAction,
  saveSkillsShowLevelAction,
  saveTemplateAction,
  saveTextSettingsAction,
} from "@/app/actions/resume";
import { AiToolsFab } from "@/components/builder/ai-tools-fab";
import { BuilderHeaderBar } from "@/components/builder/builder-header-bar";
import { CollapsibleSection } from "@/components/builder/collapsible-section";
import { ConflictAnnouncer } from "@/components/builder/conflict-announcer";
import { CustomSectionEditor } from "@/components/builder/custom-section-editor";
import { CustomizePanel } from "@/components/builder/customize-panel";
import { EducationForm } from "@/components/builder/education-form";
import { EmploymentForm } from "@/components/builder/employment-form";
import { LanguagesForm } from "@/components/builder/languages-form";
import { LeaveGuardDialog } from "@/components/builder/leave-guard-dialog";
import { LinksForm } from "@/components/builder/links-form";
import { loadDescriptionEditor } from "@/components/builder/load-description-editor";
import { MobileSectionNav } from "@/components/builder/mobile-section-nav";
import { PersonalDetailsForm } from "@/components/builder/personal-details-form";
import { ReadyFieldset } from "@/components/builder/ready-fieldset";
import { RecentlyDeletedPanel } from "@/components/builder/recently-deleted-panel";
import { ResumePager } from "@/components/builder/resume-pager";
import { ResumePreview } from "@/components/builder/resume-preview";
import { SectionConflictBanner } from "@/components/builder/section-conflict-banner";
import { ShareDialog } from "@/components/builder/share-dialog";
import { SkillsForm } from "@/components/builder/skills-form";
import { SortableBlock } from "@/components/builder/sortable-block";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { UiTextProvider } from "@/lib/i18n/ui-text-context";
import { PAGE_FORMAT_WIDTH_PX } from "@/lib/pdf/page-dimensions";
import { useContainerScale } from "@/lib/pdf/use-container-scale";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import type { DocumentMessages } from "@/lib/resume/document-text";
import { ResumeIdProvider } from "@/lib/resume/resume-id-context";
import {
  CHECKED_SECTIONS,
  type CheckedSection,
  type SectionVersions,
} from "@/lib/resume/section-versions";
import { TEMPLATE_METADATA } from "@/lib/resume/template-metadata";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useExportDownload } from "@/lib/resume/use-export-download";
import { usePageSaves } from "@/lib/resume/use-page-saves";
import { useSectionCollapse } from "@/lib/resume/use-section-collapse";
import { cn } from "@/lib/utils";
import {
  type CustomSectionInput,
  type EducationEntryInput,
  type EmploymentEntryInput,
  type LanguageEntryInput,
  type LayoutSettingsInput,
  type LinkEntryInput,
  PRESET_ACCENT_COLORS,
  type PersonalDetailsInput,
  type SkillEntryInput,
  type TemplateId,
  type TextSettingsInput,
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

// The checked sections in the order the page shows them, custom sections at
// the first one (spec 0014): the first with an open conflict is the one a
// blocked export names.
export function pageSectionOrder(sectionOrder: string[]): CheckedSection[] {
  const keys = sectionOrder.map((key) => (key.startsWith("custom:") ? "customSections" : key));
  return [...new Set(["personalDetails", "links", ...keys, "customSections"])].filter(
    (key): key is CheckedSection => (CHECKED_SECTIONS as readonly string[]).includes(key),
  );
}

// One reorderable section: `title` heads its block, `name` labels it in
// the move buttons and the mobile nav (a custom section's own title).
type OrderedSection = {
  title: string;
  description?: string;
  name: string;
  form: ReactNode;
  banner?: ReactNode;
};

type BuilderShellProps = {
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
  // Spec 0013, AC-6/AC-7: the language the document prints in, and the
  // ResumeDocument text for all four, so a change shows at once.
  initialDocumentLanguage: Locale;
  documentMessages: Record<Locale, DocumentMessages>;
  initialShareId: string | null;
  initialShareExpiresAt?: string | null;
  initialSharingEnabled: boolean;
  // The counters each section's first save starts from (spec 0014).
  initialSectionVersions: SectionVersions;
  labels: BuilderLabels;
};

// Spec 0013: the provider sits above the shell body, because the body's own
// hooks (useAutosave) read UI text too.
export function BuilderShell(props: BuilderShellProps) {
  return (
    <UiTextProvider value={props.labels.uiText}>
      <BuilderShellBody {...props} />
    </UiTextProvider>
  );
}

function BuilderShellBody({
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
  initialDocumentLanguage,
  documentMessages,
  initialShareId,
  // Optional: a resume created before share expiry existed simply has
  // none, and the dialog renders accordingly.
  initialShareExpiresAt = null,
  initialSharingEnabled,
  initialSectionVersions,
}: BuilderShellProps) {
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
  const [documentLanguage, setDocumentLanguage] = useState(initialDocumentLanguage);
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
      documentLanguage,
      documentMessages: documentMessages[documentLanguage],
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
      documentLanguage,
      documentMessages,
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

  // Fixed sections (Personal details/Links) use their own literal keys
  // since they're not part of sectionOrder.
  const collapse = useSectionCollapse(["personal-details", "links", ...sectionOrder]);

  // Targets match each section's id="section-<key>" wrapper or
  // SortableBlock's scrollAnchorId, kept in the DOM regardless of
  // collapsed state.
  function jumpToSection(key: string) {
    collapse.expand(key);
    document
      .getElementById(`section-${key}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Every save of the page runs here, not in the forms (spec 0014): this
  // body holds every section's value and stays mounted when a form does not.
  //
  // `loads` counts "load newer" per section and is part of its form's key,
  // so React Hook Form and the editor start again from the new values.
  const [loads, setLoads] = useState<Partial<Record<CheckedSection, number>>>({});
  function checked<T>(section: CheckedSection, setValue: (value: T) => void) {
    return {
      section,
      version: initialSectionVersions[section],
      onLoad: (value: T) => {
        setValue(value);
        setLoads((current) => ({ ...current, [section]: (current[section] ?? 0) + 1 }));
      },
    };
  }
  const personalDetailsSave = useAutosave(
    personalDetails,
    (value, version) => savePersonalDetailsAction(value, resumeId, version),
    checked("personalDetails", setPersonalDetails),
  );
  const linksSave = useAutosave(
    links,
    (value, version) => saveLinksAction(value, resumeId, version),
    checked("links", setLinks),
  );
  const employmentSave = useAutosave(
    employment,
    (value, version) => saveEmploymentAction(value, resumeId, version),
    checked("employment", setEmployment),
  );
  const educationSave = useAutosave(
    education,
    (value, version) => saveEducationAction(value, resumeId, version),
    checked("education", setEducation),
  );
  const skillsSave = useAutosave(
    skills,
    (value, version) => saveSkillsAction(value, resumeId, version),
    checked("skills", setSkills),
  );
  const languagesSave = useAutosave(
    languages,
    (value, version) => saveLanguagesAction(value, resumeId, version),
    checked("languages", setLanguages),
  );
  const customSectionsSave = useAutosave(
    customSections,
    (value, version) => saveCustomSectionsAction(value, resumeId, version),
    checked("customSections", setCustomSections),
  );
  const { conflicts, settleSaves } = usePageSaves(
    {
      personalDetails: personalDetailsSave,
      links: linksSave,
      employment: employmentSave,
      education: educationSave,
      skills: skillsSave,
      languages: languagesSave,
      customSections: customSectionsSave,
    },
    pageSectionOrder(sectionOrder),
  );

  // `baseOrder`, not the derived `sectionOrder`: it changes only when the
  // person moves, adds or removes a section, so loading another tab's
  // custom sections never saves an order over the one stored with them.
  useAutosave(baseOrder, (value) => saveSectionOrderAction(value, resumeId));
  // The settings go through the same hook, unchecked, so an export waits for
  // them too (spec 0014, AC-9).
  useAutosave(templateId, (value) => saveTemplateAction(value, resumeId), { sendNow: true });
  useAutosave(accentColor, (value) => saveAccentColorAction(value, resumeId), {
    // A custom color changes many times while it is dragged.
    sendNow: accentColor === null || PRESET_ACCENT_COLORS.some((color) => color === accentColor),
  });
  useAutosave(skillsShowLevel, (value) => saveSkillsShowLevelAction(value, resumeId), {
    sendNow: true,
  });
  useAutosave(languagesShowLevel, (value) => saveLanguagesShowLevelAction(value, resumeId), {
    sendNow: true,
  });
  useAutosave(textSettings, (value) => saveTextSettingsAction(value, resumeId));
  useAutosave(layoutSettings, (value) => saveLayoutSettingsAction(value, resumeId));
  useAutosave(documentLanguage, (value) => saveDocumentLanguageAction(value, resumeId));

  // KeyboardSensor gives section reordering a non-drag path — Tab to the
  // drag handle, Space to pick up, arrow keys to move, Space again to drop.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // The one reorder path, shared by a drag drop and the mobile ↑/↓
  // buttons SortableBlock renders in place of a drag handle.
  function reorderSection(key: string, toIndex: number) {
    const fromIndex = sectionOrder.indexOf(key);
    if (
      fromIndex === -1 ||
      toIndex < 0 ||
      toIndex >= sectionOrder.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    setBaseOrder(arrayMove(sectionOrder, fromIndex, toIndex));
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (over) {
      reorderSection(String(active.id), sectionOrder.indexOf(String(over.id)));
    }
  }

  // Stable, so the memoised custom section editors skip a keystroke made
  // in another section (spec 0010, AC-11).
  const updateCustomSection = useCallback((id: string, value: CustomSectionInput) => {
    setCustomSections((current) => current.map((section) => (section.id === id ? value : section)));
  }, []);

  const sectionOrderRef = useRef(sectionOrder);
  useEffect(() => {
    sectionOrderRef.current = sectionOrder;
  }, [sectionOrder]);
  const removeCustomSection = useCallback((id: string) => {
    setCustomSections((current) => current.filter((section) => section.id !== id));
    setBaseOrder(sectionOrderRef.current.filter((key) => key !== `custom:${id}`));
  }, []);

  function addCustomSection() {
    const id = crypto.randomUUID();
    setCustomSections((current) => [...current, { id, title: "", items: [] }]);
    setBaseOrder([...sectionOrder, `custom:${id}`]);
  }

  // One table for every reorderable section, so they render through a
  // single SortableBlock below. Forms are elements, not renders: building
  // all four each render is cheap, and their props are the same stable
  // values as before (spec 0010, AC-11/12), so the memoised forms still
  // skip a render that doesn't concern them.
  const builtInSections: Record<string, OrderedSection> = {
    employment: {
      title: labels.experienceTitle,
      description: labels.experienceDescription,
      name: labels.experienceTitle,
      banner: <SectionConflictBanner controls={employmentSave} className="mb-4" />,
      form: (
        <EmploymentForm
          key={loads.employment}
          editorLoadFailedLabel={labels.editorLoadFailed}
          validationLabels={labels.validation}
          defaultValues={employment}
          onValuesChange={setEmployment}
          documentLanguage={documentLanguage}
        />
      ),
    },
    education: {
      title: labels.educationTitle,
      description: labels.educationDescription,
      name: labels.educationTitle,
      banner: <SectionConflictBanner controls={educationSave} className="mb-4" />,
      form: (
        <EducationForm
          key={loads.education}
          editorLoadFailedLabel={labels.editorLoadFailed}
          validationLabels={labels.validation}
          defaultValues={education}
          onValuesChange={setEducation}
        />
      ),
    },
    skills: {
      title: labels.skillsTitle,
      description: labels.skillsDescription,
      name: labels.skillsTitle,
      banner: <SectionConflictBanner controls={skillsSave} className="mb-4" />,
      form: (
        <SkillsForm
          key={loads.skills}
          defaultValues={skills}
          showLevel={skillsShowLevel}
          onShowLevelChange={setSkillsShowLevel}
          onValuesChange={setSkills}
        />
      ),
    },
    languages: {
      title: labels.languagesTitle,
      description: labels.languagesDescription,
      name: labels.languagesTitle,
      banner: <SectionConflictBanner controls={languagesSave} className="mb-4" />,
      form: (
        <LanguagesForm
          key={loads.languages}
          defaultValues={languages}
          showLevel={languagesShowLevel}
          onShowLevelChange={setLanguagesShowLevel}
          onValuesChange={setLanguages}
        />
      ),
    },
  };

  const firstCustomKey = sectionOrder.find((key) => key.startsWith("custom:"));

  function orderedSection(key: string): OrderedSection | null {
    if (Object.hasOwn(builtInSections, key)) {
      return builtInSections[key];
    }
    const id = key.slice("custom:".length);
    const section = customSections.find((candidate) => candidate.id === id);
    if (!key.startsWith("custom:") || !section) {
      return null;
    }
    return {
      title: labels.customSectionTitle,
      name: section.title || labels.customSectionTitle,
      // One check covers the whole list, so one banner, on the first.
      banner: key === firstCustomKey && (
        <SectionConflictBanner controls={customSectionsSave} className="mb-4" />
      ),
      form: (
        <CustomSectionEditor
          key={loads.customSections}
          editorLoadFailedLabel={labels.editorLoadFailed}
          value={section}
          onValuesChange={updateCustomSection}
          onRemove={removeCustomSection}
        />
      ),
    };
  }

  const mobileNavSections = [
    { key: "personal-details", label: labels.personalDetailsTitle },
    { key: "links", label: labels.linksTitle },
    ...sectionOrder.map((key) => ({
      key,
      label: orderedSection(key)?.name ?? labels.customSectionTitle,
    })),
  ];

  const exportHref = resumeId ? `/api/resumes/export?resumeId=${resumeId}` : "/api/resumes/export";
  const exportDocxHref = resumeId
    ? `/api/resumes/export-docx?resumeId=${resumeId}`
    : "/api/resumes/export-docx";
  const { pending: exportPending, exportFile } = useExportDownload(
    labels.exportMessages,
    settleSaves,
  );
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
      <ConflictAnnouncer conflicts={conflicts} />
      <LeaveGuardDialog active={conflicts.length > 0} />
      {/* Locked until startup so a click or keystroke is never lost
        (spec 0012, AC-6); same for the left column below. */}
      <ReadyFieldset>
        <BuilderHeaderBar
          labels={labels}
          initialName={initialName}
          allCollapsed={collapse.allCollapsed}
          onToggleAllCollapsed={collapse.toggleAll}
        />
      </ReadyFieldset>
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
          <ReadyFieldset className="flex flex-col gap-(--rhythm-lg)">
            {activeTab === "edit" && (
              <MobileSectionNav
                label={labels.jumpToSection}
                sections={mobileNavSections}
                onSelect={jumpToSection}
              />
            )}
            {activeTab === "customize" && (
              <CustomizePanel
                templateId={templateId}
                onTemplateChange={setTemplateId}
                accentColor={accentColor}
                onAccentColorChange={setAccentColor}
                textSettings={textSettings}
                onTextSettingsChange={setTextSettings}
                documentLanguage={documentLanguage}
                onDocumentLanguageChange={setDocumentLanguage}
                layoutSettings={layoutSettings}
                onLayoutSettingsChange={setLayoutSettings}
              />
            )}
            {activeTab === "edit" && (
              <>
                <div id="section-personal-details">
                  <SectionConflictBanner controls={personalDetailsSave} className="mb-4" />
                  <CollapsibleSection
                    title={labels.personalDetailsTitle}
                    description={labels.personalDetailsDescription}
                    collapsed={collapse.isCollapsed("personal-details")}
                    onToggleCollapsed={() => collapse.toggle("personal-details")}
                  >
                    <PersonalDetailsForm
                      key={loads.personalDetails}
                      defaultValues={personalDetails}
                      onValuesChange={setPersonalDetails}
                      uploadLabels={labels.upload}
                      validationLabels={labels.validation}
                    />
                  </CollapsibleSection>
                </div>
                <div id="section-links">
                  <SectionConflictBanner controls={linksSave} className="mb-4" />
                  <CollapsibleSection
                    title={labels.linksTitle}
                    description={labels.linksDescription}
                    collapsed={collapse.isCollapsed("links")}
                    onToggleCollapsed={() => collapse.toggle("links")}
                  >
                    <LinksForm key={loads.links} defaultValues={links} onValuesChange={setLinks} />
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
                        const section = orderedSection(key);
                        if (!section) {
                          return null;
                        }
                        return (
                          <SortableBlock
                            key={key}
                            id={key}
                            scrollAnchorId={`section-${key}`}
                            banner={section.banner}
                            title={section.title}
                            description={section.description}
                            collapsed={collapse.isCollapsed(key)}
                            onToggleCollapsed={() => collapse.toggle(key)}
                            onMoveUp={() => reorderSection(key, index - 1)}
                            onMoveDown={() => reorderSection(key, index + 1)}
                            canMoveUp={index > 0}
                            canMoveDown={index < sectionOrder.length - 1}
                            moveUpLabel={`Move ${section.name} section up`}
                            moveDownLabel={`Move ${section.name} section down`}
                          >
                            {section.form}
                          </SortableBlock>
                        );
                      })}
                    </div>
                  </SortableContext>
                </DndContext>

                <div className="flex flex-col">
                  {!firstCustomKey && (
                    <SectionConflictBanner controls={customSectionsSave} className="mb-4" />
                  )}
                  <Button type="button" variant="outline" onClick={addCustomSection}>
                    {labels.addCustomSection}
                  </Button>
                </div>
                <RecentlyDeletedPanel beforeRestore={settleSaves} />
              </>
            )}
          </ReadyFieldset>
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
    </ResumeIdProvider>
  );
}
