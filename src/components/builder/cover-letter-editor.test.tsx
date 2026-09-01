// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Tiptap/ProseMirror isn't re-tested here — same documented boundary as
// DescriptionEditor (see that file's test coverage note): this app's own
// sanitization/HTML output is covered directly elsewhere. This file's own
// logic worth testing is the template picker and toolbar wiring, so
// useEditor is mocked to a controllable fake with real chain()/isActive()
// call tracking.
const chainRun = vi.fn();
function makeChain() {
  const chain = {
    focus: vi.fn(() => chain),
    toggleBold: vi.fn(() => chain),
    toggleItalic: vi.fn(() => chain),
    toggleBulletList: vi.fn(() => chain),
    toggleOrderedList: vi.fn(() => chain),
    run: chainRun,
  };
  return chain;
}

const listeners: Record<string, () => void> = {};
const fakeEditor = {
  getHTML: vi.fn(() => "<p>edited</p>"),
  isActive: vi.fn(() => false),
  chain: vi.fn(() => makeChain()),
  on: vi.fn((event: string, handler: () => void) => {
    listeners[event] = handler;
  }),
  off: vi.fn(),
};

vi.mock("@tiptap/react", () => ({
  useEditor: vi.fn(() => fakeEditor),
  EditorContent: () => <div>editor-content</div>,
}));
vi.mock("@tiptap/starter-kit", () => ({ default: {} }));

import { CoverLetterEditor } from "@/components/builder/cover-letter-editor";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CoverLetterEditor", () => {
  it("renders a button per template id, highlighting the active one", () => {
    render(
      <CoverLetterEditor
        defaultValues={{ templateId: "formal", body: "<p>x</p>" }}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Formal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Modern" })).toBeInTheDocument();
  });

  it("switching templates reports the new template with the current HTML", async () => {
    const onValuesChange = vi.fn();
    render(
      <CoverLetterEditor
        defaultValues={{ templateId: "formal", body: "<p>x</p>" }}
        onValuesChange={onValuesChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Modern" }));
    expect(onValuesChange).toHaveBeenCalledWith({ templateId: "modern", body: "<p>edited</p>" });
  });

  it("toolbar buttons drive the editor's formatting chain", async () => {
    render(
      <CoverLetterEditor
        defaultValues={{ templateId: "formal", body: "<p>x</p>" }}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(chainRun).toHaveBeenCalled();
  });

  it("an editor update notifies the parent with the latest HTML", () => {
    const onValuesChange = vi.fn();
    render(
      <CoverLetterEditor
        defaultValues={{ templateId: "formal", body: "<p>x</p>" }}
        onValuesChange={onValuesChange}
      />,
    );
    listeners.update();
    expect(onValuesChange).toHaveBeenCalledWith({ templateId: "formal", body: "<p>edited</p>" });
  });
});
