import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { enTranslations } from "@/lib/test/translations";

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: vi.fn(enTranslations) }));
vi.mock("@/lib/resume/document-messages", async () => {
  const { documentText } = await import("@/lib/test/translations");
  return { getDocumentText: vi.fn(async (language: never) => documentText(language)) };
});
vi.mock("./load-shared-resume", () => ({ loadSharedResume: vi.fn() }));
// The viewer loads next/font; the metadata does not use it.
vi.mock("./shared-resume-viewer", () => ({ SharedResumeViewer: () => null }));
// Keep the element the image route builds, so the test can read its text.
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(public element: ReactElement) {}
  },
}));

import { loadSharedResume } from "./load-shared-resume";
import Image from "./opengraph-image";
import { generateMetadata } from "./page";

type Shared = NonNullable<Awaited<ReturnType<typeof loadSharedResume>>>;

function shared(language: string | undefined, fullName = "", headline = ""): Shared {
  return { documentLanguage: language, personalDetails: { fullName, headline } } as never;
}

const params = Promise.resolve({ shareId: "share-1" });

async function imageText() {
  const response = (await Image({ params })) as unknown as { element: ReactElement };
  return renderToStaticMarkup(response.element);
}

beforeEach(() => {
  vi.mocked(loadSharedResume).mockReset();
});

// covers: spec 0013 AC-7 (share page document text) and AC-9 (page titles)
describe("shared resume metadata", () => {
  it("writes the alt text, fallback name and description in the resume's language", async () => {
    vi.mocked(loadSharedResume).mockResolvedValue(shared("fr"));

    const metadata = await generateMetadata({ params });

    expect(metadata.title).toBe("CV");
    expect(metadata.description).toBe("Consultez le CV de CV sur Jovra.");
    expect(metadata.openGraph?.images).toEqual([
      expect.objectContaining({ url: "/r/share-1/opengraph-image", alt: "CV" }),
    ]);
  });

  it("keeps the name and headline the owner typed", async () => {
    vi.mocked(loadSharedResume).mockResolvedValue(shared("fr", "Élise Martin", "Architecte"));

    const metadata = await generateMetadata({ params });

    expect(metadata.title).toBe("Élise Martin");
    expect(metadata.description).toBe("Architecte");
  });

  it("reads a row with no language as English", async () => {
    vi.mocked(loadSharedResume).mockResolvedValue(shared(undefined));

    const metadata = await generateMetadata({ params });

    expect(metadata.title).toBe("Resume");
    expect(metadata.description).toBe("View Resume's resume on Jovra.");
  });

  it("titles a missing share from the Metadata namespace and keeps it out of search", async () => {
    vi.mocked(loadSharedResume).mockResolvedValue(null);

    const metadata = await generateMetadata({ params });

    expect(metadata).toEqual({ title: "Resume not found" });
  });

  it("marks a live share as unlisted", async () => {
    vi.mocked(loadSharedResume).mockResolvedValue(shared("en", "Ada"));

    expect((await generateMetadata({ params })).robots).toEqual({ index: false });
  });
});

// covers: spec 0013 AC-7 (Open Graph fallback name)
describe("shared resume Open Graph image", () => {
  it("shows the fallback name in the resume's language", async () => {
    vi.mocked(loadSharedResume).mockResolvedValue(shared("fr"));

    const html = await imageText();

    expect(html).toContain(">CV<");
    expect(html).not.toContain("Resume");
  });

  it("shows the typed name and headline as they are", async () => {
    vi.mocked(loadSharedResume).mockResolvedValue(shared("ro", "Ioana Ștefănescu", "Inginer"));

    const html = await imageText();

    expect(html).toContain("Ioana Ștefănescu");
    expect(html).toContain("Inginer");
  });
});
