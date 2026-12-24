// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-resume-inter" }),
  Lora: () => ({ variable: "--font-resume-lora" }),
  Lato: () => ({ variable: "--font-resume-lato" }),
}));

import { ResumePreview } from "@/components/builder/resume-preview";
import { PAGE_FORMAT_HEIGHT_PX } from "@/lib/pdf/page-dimensions";
import { allDocumentMessages } from "@/lib/test/translations";
import { defaultLayoutSettings, defaultPersonalDetails } from "@/lib/validations/resume";

const basePersonalDetails = { ...defaultPersonalDetails, fullName: "Ada Lovelace" };

function renderPreview(overrides: Partial<React.ComponentProps<typeof ResumePreview>> = {}) {
  return render(
    <ResumePreview
      documentLanguage="en"
      documentMessages={allDocumentMessages.en}
      personalDetails={basePersonalDetails}
      links={[]}
      employment={[]}
      education={[]}
      skills={[]}
      languages={[]}
      customSections={[]}
      sectionOrder={["employment", "education", "skills", "languages"]}
      templateId="minimal"
      {...overrides}
    />,
  );
}

describe("ResumePreview — identity block", () => {
  it("renders the full name", () => {
    renderPreview();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ada Lovelace");
  });

  it("falls back to 'Your name' when fullName is empty", () => {
    renderPreview({ personalDetails: { ...defaultPersonalDetails, fullName: "" } });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your name");
  });

  it("shows the headline only when set", () => {
    const { rerender } = renderPreview();
    expect(screen.queryByText("Senior Engineer")).not.toBeInTheDocument();
    rerender(
      <ResumePreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        personalDetails={{ ...basePersonalDetails, headline: "Senior Engineer" }}
        links={[]}
        employment={[]}
        education={[]}
        skills={[]}
        languages={[]}
        customSections={[]}
        sectionOrder={[]}
        templateId="minimal"
      />,
    );
    expect(screen.getByText("Senior Engineer")).toBeInTheDocument();
  });

  it("shows initials when there's no photo", () => {
    renderPreview({ personalDetails: { ...basePersonalDetails, showPhoto: true, photo: null } });
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  it("shows the photo image when a photo exists and showPhoto is true", () => {
    // alt="" on the avatar (the wrapping div is already aria-hidden)
    // deliberately removes it from the accessibility tree — queried by
    // tag, not role, since getByRole("img") correctly excludes it.
    const { container } = renderPreview({
      personalDetails: {
        ...basePersonalDetails,
        showPhoto: true,
        photo: { url: "https://x.com/a.jpg", pathname: "a.jpg" },
      },
    });
    expect(container.querySelector("img")).toHaveAttribute("src", "https://x.com/a.jpg");
  });

  it("falls back to initials when a photo exists but showPhoto is false", () => {
    const { container } = renderPreview({
      personalDetails: {
        ...basePersonalDetails,
        showPhoto: false,
        photo: { url: "https://x.com/a.jpg", pathname: "a.jpg" },
      },
    });
    expect(container.querySelector("img")).not.toBeInTheDocument();
    expect(screen.getByText("AL")).toBeInTheDocument();
  });
});

describe("ResumePreview — contact line", () => {
  it("joins email/phone/location/nationality/link urls", () => {
    const { container } = renderPreview({
      personalDetails: { ...basePersonalDetails, email: "a@b.com", phone: "555", location: "NYC" },
      links: [{ id: "1", label: "", url: "https://x.com", type: "other" }],
    });
    expect(container.querySelector(".contact")).toHaveTextContent(
      "a@b.com · 555 · NYC · https://x.com",
    );
  });

  it("omits dateOfBirth/maritalStatus from the contact line when their show flags are false", () => {
    const { container } = renderPreview({
      personalDetails: {
        ...basePersonalDetails,
        dateOfBirth: "1990-01-01",
        showDateOfBirth: false,
        maritalStatus: "single",
        showMaritalStatus: false,
      },
    });
    expect(container.querySelector(".contact")).toBeNull();
  });

  it("includes dateOfBirth/maritalStatus when their show flags are true", () => {
    const { container } = renderPreview({
      personalDetails: {
        ...basePersonalDetails,
        dateOfBirth: "1990-01-01",
        showDateOfBirth: true,
        maritalStatus: "single",
        showMaritalStatus: true,
      },
    });
    expect(container.querySelector(".contact")).toHaveTextContent("1990-01-01 · single");
  });

  it("renders no .contact element at all when there's nothing to show", () => {
    const { container } = renderPreview();
    expect(container.querySelector(".contact")).toBeNull();
  });
});

describe("ResumePreview — summary", () => {
  it("renders the summary only when set", () => {
    const { container, rerender } = renderPreview();
    expect(container.querySelector(".summary")).toBeNull();
    rerender(
      <ResumePreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        personalDetails={{ ...basePersonalDetails, summary: "Builds things." }}
        links={[]}
        employment={[]}
        education={[]}
        skills={[]}
        languages={[]}
        customSections={[]}
        sectionOrder={[]}
        templateId="minimal"
      />,
    );
    expect(container.querySelector(".summary")).toHaveTextContent("Builds things.");
  });
});

describe("ResumePreview — employment section", () => {
  const entry = {
    id: "1",
    company: "Acme",
    title: "Engineer",
    location: "",
    startDate: "2020-01",
    endDate: "2022-01",
    current: false,
    description: "<p>Did stuff</p>",
  };

  it("renders nothing when there are no entries", () => {
    const { container } = renderPreview();
    expect(container.querySelector('[data-section="employment"]')).toBeNull();
  });

  it("renders a title, company, and date range", () => {
    const { container } = renderPreview({ employment: [entry] });
    const section = container.querySelector('[data-section="employment"]');
    expect(section).toHaveTextContent("Engineer · Acme");
    expect(section).toHaveTextContent("2020-01 – 2022-01");
  });

  it("falls back to 'Untitled role' when the title is blank", () => {
    const { container } = renderPreview({ employment: [{ ...entry, title: "" }] });
    expect(container.querySelector(".entry-title")).toHaveTextContent("Untitled role · Acme");
  });

  it("shows 'Present' for a current role", () => {
    const { container } = renderPreview({ employment: [{ ...entry, current: true, endDate: "" }] });
    expect(container.querySelector(".entry-meta")).toHaveTextContent("2020-01 – Present");
  });

  it("formats dates per the numeric-slash layout setting", () => {
    const { container } = renderPreview({
      employment: [entry],
      layoutSettings: {
        pageFormat: null,
        dateFormat: "numeric-slash",
        marginTopBottom: null,
        marginLeftRight: null,
        sectionGap: null,
        titleGap: null,
        entryGap: null,
        contentGap: null,
      },
    });
    expect(container.querySelector(".entry-meta")).toHaveTextContent("01/2020 – 01/2022");
  });

  it("renders the sanitized description HTML with dir=auto", () => {
    const { container } = renderPreview({ employment: [entry] });
    const desc = container.querySelector(".entry-desc");
    expect(desc).toHaveAttribute("dir", "auto");
    expect(desc?.innerHTML).toBe("<p>Did stuff</p>");
  });

  it("cleans the description again in the browser (spec 0007, AC-8)", () => {
    const { container } = renderPreview({
      employment: [
        { ...entry, description: "<p>Did stuff</p><img src=x onerror=alert(1)><script>x</script>" },
      ],
    });
    const desc = container.querySelector(".entry-desc");
    expect(desc?.innerHTML).toBe("<p>Did stuff</p>");
    expect(desc?.querySelector("img, script")).toBeNull();
  });

  it("only shows a location span when the entry has one", () => {
    const { container, rerender } = renderPreview({ employment: [entry] });
    expect(container.querySelector(".entry-location")).toBeNull();
    rerender(
      <ResumePreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        personalDetails={basePersonalDetails}
        links={[]}
        employment={[{ ...entry, location: "Remote" }]}
        education={[]}
        skills={[]}
        languages={[]}
        customSections={[]}
        sectionOrder={["employment"]}
        templateId="minimal"
      />,
    );
    expect(container.querySelector(".entry-location")).toHaveTextContent("Remote");
  });
});

describe("ResumePreview — education section", () => {
  it("falls back to 'Untitled program' when the degree is blank", () => {
    const { container } = renderPreview({
      education: [
        {
          id: "1",
          school: "MIT",
          degree: "",
          field: "",
          startDate: "",
          endDate: "",
          current: false,
          description: "",
        },
      ],
    });
    expect(container.querySelector(".entry-title")).toHaveTextContent("Untitled program · MIT");
  });
});

describe("ResumePreview — skills/languages proficiency", () => {
  it("hides the level bar when showLevel is false, even with a level set", () => {
    const { container } = renderPreview({
      skills: [{ id: "1", name: "Go", level: 4 }],
      skillsShowLevel: false,
    });
    expect(container.querySelector(".level-bar")).toBeNull();
  });

  it("shows the level bar with an accessible label when showLevel is true", () => {
    const { container } = renderPreview({
      skills: [{ id: "1", name: "Go", level: 4 }],
      skillsShowLevel: true,
    });
    const bar = container.querySelector(".level-bar");
    expect(bar).toHaveAttribute("aria-label", "Proficiency: 4 of 5");
    expect(bar).toHaveAttribute("data-level", "4");
  });

  it("hides the level bar when the item has no level, even with showLevel true", () => {
    const { container } = renderPreview({
      skills: [{ id: "1", name: "Go", level: null }],
      skillsShowLevel: true,
    });
    expect(container.querySelector(".level-bar")).toBeNull();
  });

  it("renders a languages section independent of skills", () => {
    const { container } = renderPreview({
      languages: [{ id: "1", name: "Spanish", level: null }],
    });
    expect(container.querySelector('[data-section="languages"]')).toHaveTextContent("Spanish");
  });
});

describe("ResumePreview — links list", () => {
  it("labels a link by its type when no explicit label is set", () => {
    const { container } = renderPreview({
      links: [{ id: "1", label: "", url: "https://x.com", type: "linkedin" }],
    });
    expect(container.querySelector(".links-list-item")).toHaveTextContent("LinkedIn");
  });

  it("uses the explicit label over the type default when given", () => {
    const { container } = renderPreview({
      links: [{ id: "1", label: "My GitHub", url: "https://x.com", type: "other" }],
    });
    expect(container.querySelector(".links-list-item")).toHaveTextContent("My GitHub");
  });

  it("renders a real href, not just text", () => {
    const { container } = renderPreview({
      links: [{ id: "1", label: "", url: "https://x.com", type: "other" }],
    });
    expect(container.querySelector(".links-list-item")).toHaveAttribute("href", "https://x.com");
  });
});

describe("ResumePreview — custom sections", () => {
  it("renders a custom section title and items", () => {
    const { container } = renderPreview({
      sectionOrder: ["custom:cs1"],
      customSections: [
        {
          id: "cs1",
          title: "Awards",
          items: [
            {
              id: "i1",
              heading: "Best in Show",
              subheading: "",
              dateRange: "2023",
              description: "",
            },
          ],
        },
      ],
    });
    const section = container.querySelector('[data-section="custom"]');
    expect(section).toHaveTextContent("Awards");
    expect(section).toHaveTextContent("Best in Show");
  });

  it("renders nothing for a custom: key whose section no longer exists", () => {
    const { container } = renderPreview({ sectionOrder: ["custom:missing"], customSections: [] });
    expect(container.querySelector('[data-section="custom"]')).toBeNull();
  });

  it("auto-appends languages to the order when the resume has languages but sectionOrder predates the field", () => {
    const { container } = renderPreview({
      sectionOrder: ["employment"], // no "languages" key at all
      languages: [{ id: "1", name: "French", level: null }],
    });
    expect(container.querySelector('[data-section="languages"]')).toHaveTextContent("French");
  });
});

describe("ResumePreview — two-column templates", () => {
  it("routes skills/languages into the sidebar for the professional template", () => {
    const { container } = renderPreview({
      templateId: "professional",
      sectionOrder: ["skills"],
      skills: [{ id: "1", name: "Go", level: null }],
    });
    const sidebar = container.querySelector(".sidebar-stack");
    expect(sidebar).toBeTruthy();
    expect(sidebar).toHaveTextContent("Go");
  });

  it("routes employment into the main column, not the sidebar, for professional", () => {
    const { container } = renderPreview({
      templateId: "professional",
      sectionOrder: ["employment"],
      employment: [
        {
          id: "1",
          company: "Acme",
          title: "Eng",
          location: "",
          startDate: "",
          endDate: "",
          current: false,
          description: "",
        },
      ],
    });
    expect(container.querySelector(".sidebar-stack")).not.toHaveTextContent("Acme");
    expect(container.querySelector(".main-stack")).toHaveTextContent("Acme");
  });

  it("also routes custom sections into the essential sidebar (unlike professional)", () => {
    const { container } = renderPreview({
      templateId: "essential",
      sectionOrder: ["custom:cs1"],
      customSections: [
        {
          id: "cs1",
          title: "Awards",
          items: [{ id: "i1", heading: "x", subheading: "", dateRange: "", description: "" }],
        },
      ],
    });
    expect(container.querySelector(".sidebar-stack")).toHaveTextContent("Awards");
  });

  // Same routing as essential — the reference design shows a "Hobbies"
  // custom section in the sidebar, under Languages.
  it("also routes custom sections into the milan sidebar", () => {
    const { container } = renderPreview({
      templateId: "milan",
      sectionOrder: ["custom:cs1"],
      customSections: [
        {
          id: "cs1",
          title: "Hobbies",
          items: [
            {
              id: "i1",
              heading: "Hiking, Traveling, Snorkeling",
              subheading: "",
              dateRange: "",
              description: "",
            },
          ],
        },
      ],
    });
    expect(container.querySelector(".sidebar-stack")).toHaveTextContent("Hobbies");
  });

  // Unlike essential's blanket custom-section routing, milan only wants
  // exactly Details/Links/Skills/Languages/Hobbies in the sidebar — any
  // other custom section (title doesn't match "Hobbies") stays in main.
  it("keeps a non-Hobbies custom section out of the milan sidebar", () => {
    const { container } = renderPreview({
      templateId: "milan",
      sectionOrder: ["custom:cs1"],
      customSections: [
        {
          id: "cs1",
          title: "Awards",
          items: [{ id: "i1", heading: "x", subheading: "", dateRange: "", description: "" }],
        },
      ],
    });
    expect(container.querySelector(".sidebar-stack")).not.toHaveTextContent("Awards");
    expect(container.querySelector(".main-stack")).toHaveTextContent("Awards");
  });

  it("single-column templates render no sidebar/main split at all", () => {
    const { container } = renderPreview({ templateId: "minimal" });
    expect(container.querySelector(".sidebar-stack")).toBeNull();
    expect(container.querySelector(".main-stack")).toBeNull();
  });

  it("Banner routes skills into the sidebar and spans the name block above both columns", () => {
    const { container } = renderPreview({
      templateId: "banner",
      sectionOrder: ["skills"],
      skills: [{ id: "1", name: "Go", level: null }],
    });
    expect(container.querySelector(".sidebar-stack")).toHaveTextContent("Go");
    // "span" placement: the name block sits outside both stacks, so it's
    // a sibling of .sidebar-stack/.main-stack, not nested inside either.
    expect(container.querySelector(".sidebar-stack h1")).toBeNull();
    expect(container.querySelector(".main-stack h1")).toBeNull();
  });

  it("routes skills into the sidebar and spans the name block above both columns for confetti", () => {
    const { container } = renderPreview({
      templateId: "confetti",
      sectionOrder: ["skills"],
      skills: [{ id: "1", name: "Design", level: null }],
    });
    expect(container.querySelector(".sidebar-stack")).toHaveTextContent("Design");
    expect(container.querySelector(".sidebar-stack h1")).toBeNull();
    expect(container.querySelector(".main-stack h1")).toBeNull();
  });

  it("routes skills into the sidebar for ledger, same as professional", () => {
    const { container } = renderPreview({
      templateId: "ledger",
      sectionOrder: ["skills"],
      skills: [{ id: "1", name: "Rust", level: null }],
    });
    expect(container.querySelector(".sidebar-stack")).toHaveTextContent("Rust");
  });

  // Atelier is the first template to place the name/photo block inside the
  // sidebar itself, rather than spanning above it (professional) or
  // sitting in the main column (essential).
  it("places the name block inside the sidebar for atelier, not spanning or in main", () => {
    const { container } = renderPreview({
      templateId: "atelier",
      personalDetails: { ...defaultPersonalDetails, fullName: "Jamie Rivera" },
    });
    expect(container.querySelector(".sidebar-stack h1")).toHaveTextContent("Jamie Rivera");
    expect(container.querySelector(".main-stack h1")).toBeNull();
  });
});

describe("ResumePreview — pagination frame", () => {
  it("renders no extra frame when not paginated", () => {
    const { container } = renderPreview({ paginated: false });
    expect(container.querySelector(".resume-sheet-page-frame")).toBeNull();
  });

  it("wraps the sheet in a page frame when paginated", () => {
    const { container } = renderPreview({ paginated: true });
    expect(container.querySelector(".resume-sheet-page-frame")).toBeTruthy();
  });
});

describe("ResumePreview — accent color and text settings", () => {
  it("sets the --accent-color CSS variable when given", () => {
    const { container } = renderPreview({ accentColor: "#2563eb" });
    const sheet = container.querySelector(".resume-sheet") as HTMLElement;
    expect(sheet.style.getPropertyValue("--accent-color")).toBe("#2563eb");
  });

  it("does not set --accent-color when null (uses the template's own default)", () => {
    const { container } = renderPreview({ accentColor: null });
    const sheet = container.querySelector(".resume-sheet") as HTMLElement;
    expect(sheet.style.getPropertyValue("--accent-color")).toBe("");
  });
});

describe("ResumePreview — live page format (spec 0010, AC-6)", () => {
  // usePagedPreview skips a box with no width, and jsdom lays nothing out.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("measures pages with the pageFormat prop over layoutSettings.pageFormat", () => {
    const { container } = renderPreview({
      paginated: true,
      layoutSettings: { ...defaultLayoutSettings, pageFormat: "a4" },
      pageFormat: "letter",
    });
    const sheet = container.querySelector<HTMLElement>(".resume-sheet")!;
    expect(sheet.style.getPropertyValue("--page-height")).toBe(`${PAGE_FORMAT_HEIGHT_PX.letter}px`);
  });

  it("falls back to layoutSettings.pageFormat when the prop is left out", () => {
    const { container } = renderPreview({
      paginated: true,
      layoutSettings: { ...defaultLayoutSettings, pageFormat: "letter" },
    });
    const sheet = container.querySelector<HTMLElement>(".resume-sheet")!;
    expect(sheet.style.getPropertyValue("--page-height")).toBe(`${PAGE_FORMAT_HEIGHT_PX.letter}px`);
  });
});

describe("ResumePreview — per frame measure (spec 0010, AC-7)", () => {
  // Frames are queued by hand, so a test decides when one runs.
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;
  function runFrames() {
    const pending = [...frames.values()];
    frames.clear();
    for (const callback of pending) {
      callback(0);
    }
  }

  beforeEach(() => {
    frames = new Map();
    nextFrame = 1;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.set(nextFrame, callback);
      return nextFrame++;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      frames.delete(id);
    });
    // usePagedPreview skips a box with no width, and jsdom lays nothing out.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("measures fit, then pages, in one frame, and marks the sheet ready only after it", () => {
    const { container } = renderPreview({ paginated: true, batchMeasure: true });
    const sheet = container.querySelector<HTMLElement>(".resume-sheet")!;

    expect(frames.size).toBe(1);
    expect(sheet.hasAttribute("data-fit-ready")).toBe(false);
    expect(sheet.hasAttribute("data-fit-level")).toBe(false);
    expect(sheet.style.getPropertyValue("--page-height")).toBe("");

    runFrames();

    expect(sheet.getAttribute("data-fit-ready")).toBe("true");
    expect(sheet.getAttribute("data-fit-level")).toBe("0");
    expect(sheet.style.getPropertyValue("--page-height")).toBe(`${PAGE_FORMAT_HEIGHT_PX.a4}px`);
  });

  it("cancels the pending frame on a new change and clears data-fit-ready until the next one runs", () => {
    const { container, rerender } = renderPreview({ paginated: true, batchMeasure: true });
    const sheet = container.querySelector<HTMLElement>(".resume-sheet")!;
    runFrames();
    expect(sheet.getAttribute("data-fit-ready")).toBe("true");

    const props = {
      personalDetails: basePersonalDetails,
      links: [],
      employment: [],
      education: [],
      skills: [],
      languages: [],
      customSections: [],
      sectionOrder: ["employment", "education", "skills", "languages"],
      templateId: "minimal" as const,
      paginated: true,
      batchMeasure: true,
    };
    rerender(
      <ResumePreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        {...props}
        personalDetails={{ ...basePersonalDetails, fullName: "A" }}
      />,
    );
    const firstPending = [...frames.keys()];
    rerender(
      <ResumePreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        {...props}
        personalDetails={{ ...basePersonalDetails, fullName: "Ab" }}
      />,
    );

    expect(frames.size).toBe(1);
    expect(frames.has(firstPending[0])).toBe(false);
    expect(sheet.hasAttribute("data-fit-ready")).toBe(false);

    runFrames();
    expect(sheet.getAttribute("data-fit-ready")).toBe("true");
  });

  it("schedules no frame for a render that changes nothing the fit depends on", () => {
    const { rerender } = renderPreview({ paginated: true, batchMeasure: true });
    runFrames();

    rerender(
      <ResumePreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        personalDetails={basePersonalDetails}
        links={[]}
        employment={[]}
        education={[]}
        skills={[]}
        languages={[]}
        customSections={[]}
        sectionOrder={["employment", "education", "skills", "languages"]}
        templateId="minimal"
        paginated
        batchMeasure
      />,
    );

    expect(frames.size).toBe(0);
  });

  it("cancels the pending frame on unmount", () => {
    const { unmount } = renderPreview({ paginated: true, batchMeasure: true });
    unmount();
    expect(frames.size).toBe(0);
  });

  it("measures synchronously without batchMeasure, as the print page needs", () => {
    const { container } = renderPreview({ paginated: true });
    const sheet = container.querySelector<HTMLElement>(".resume-sheet")!;

    expect(frames.size).toBe(0);
    expect(sheet.getAttribute("data-fit-ready")).toBe("true");
  });
});

// covers: spec 0013 AC-7
describe("ResumePreview — document language", () => {
  it("prints headings, labels, fallbacks, months and Present in the document's language", () => {
    const { container } = renderPreview({
      documentLanguage: "fr",
      documentMessages: allDocumentMessages.fr,
      personalDetails: { ...defaultPersonalDetails, fullName: "", nationality: "Française" },
      employment: [
        {
          id: "e1",
          title: "",
          company: "Acme",
          location: "",
          startDate: "2020-01",
          endDate: "",
          current: true,
          description: "",
        },
      ],
      skills: [{ id: "s1", name: "Rust", level: 4 }],
      sectionOrder: ["employment", "skills"],
      layoutSettings: { ...defaultLayoutSettings, dateFormat: "short-month-year" },
    });
    expect(container.querySelector(".resume-sheet")).toHaveAttribute("lang", "fr");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre nom");
    for (const text of ["Expérience", "Poste sans titre", "Compétences", "Nationalité"]) {
      expect(container).toHaveTextContent(text);
    }
    expect(container).toHaveTextContent("janv. 2020 – Aujourd'hui");
    expect(screen.getByLabelText("Niveau : 4 sur 5")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("Experience");
  });

  it("shows a section title the user typed as typed", () => {
    renderPreview({
      documentLanguage: "ro",
      documentMessages: allDocumentMessages.ro,
      customSections: [
        {
          id: "c1",
          title: "Projects",
          items: [{ id: "i1", heading: "X", subheading: "", dateRange: "", description: "" }],
        },
      ],
      sectionOrder: ["custom:c1"],
    });
    expect(screen.getByText("Projects")).toBeInTheDocument();
  });
});
