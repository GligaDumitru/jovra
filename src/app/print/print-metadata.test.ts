import { describe, expect, it, vi } from "vitest";

// Only the exported metadata is under test; the pages' data and preview
// components are stubbed so importing them needs no database or DOM.
vi.mock("@/components/builder/resume-preview", () => ({ ResumePreview: () => null }));
vi.mock("@/components/builder/cover-letter-preview", () => ({ CoverLetterPreview: () => null }));
vi.mock("@/lib/resume/service", () => ({
  getActiveResume: vi.fn(),
  resolveLinks: vi.fn(),
  resolvePersonalDetails: vi.fn(),
}));

import { metadata as coverLetterMetadata } from "@/app/print/cover-letter/page";
import { metadata as resumeMetadata } from "@/app/print/resume/page";

// covers: spec 0006 AC-10. Only the export's headless browser opens these
// pages; a search engine must never index someone's resume through them.
describe("print page metadata", () => {
  it.each([
    ["/print/resume", resumeMetadata],
    ["/print/cover-letter", coverLetterMetadata],
  ])("%s tells search engines not to index it", (_, metadata) => {
    expect(metadata.robots).toEqual({ index: false });
  });
});
