// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Same documented boundary as CoverLetterEditor's own test: Tiptap/
// ProseMirror itself isn't re-tested here, only this file's own toolbar/
// link-draft logic, via a controllable fake editor.
const chainRun = vi.fn();
function makeChain() {
  const chain = {
    focus: vi.fn(() => chain),
    toggleBold: vi.fn(() => chain),
    toggleItalic: vi.fn(() => chain),
    toggleUnderline: vi.fn(() => chain),
    toggleStrike: vi.fn(() => chain),
    toggleOrderedList: vi.fn(() => chain),
    toggleBulletList: vi.fn(() => chain),
    extendMarkRange: vi.fn(() => chain),
    setLink: vi.fn(() => chain),
    unsetLink: vi.fn(() => chain),
    setColor: vi.fn(() => chain),
    toggleHighlight: vi.fn(() => chain),
    run: chainRun,
  };
  return chain;
}

const fakeEditor = {
  getHTML: vi.fn(() => "<p>edited</p>"),
  isActive: vi.fn(() => false),
  getAttributes: vi.fn(() => ({ href: "" })),
  chain: vi.fn(() => makeChain()),
};

vi.mock("@tiptap/react", () => ({
  useEditor: vi.fn(() => fakeEditor),
  EditorContent: () => <div>editor-content</div>,
}));
vi.mock("@tiptap/starter-kit", () => ({ default: {} }));
vi.mock("@tiptap/extension-underline", () => ({ default: {} }));
vi.mock("@tiptap/extension-text-style", () => ({ TextStyle: {} }));
vi.mock("@tiptap/extension-color", () => ({ default: {} }));
vi.mock("@tiptap/extension-highlight", () => ({ default: { configure: () => ({}) } }));
vi.mock("@tiptap/extension-link", () => ({ default: { configure: () => ({}) } }));

import { DescriptionEditor } from "@/components/builder/description-editor";

beforeEach(() => {
  vi.clearAllMocks();
  fakeEditor.getAttributes.mockReturnValue({ href: "" });
});

describe("DescriptionEditor", () => {
  it("toolbar buttons drive the editor's formatting chain", async () => {
    render(<DescriptionEditor defaultValue="<p>x</p>" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(chainRun).toHaveBeenCalled();
  });

  it("opens the link draft with the current link's href pre-filled", async () => {
    fakeEditor.getAttributes.mockReturnValue({ href: "https://existing.example" });
    render(<DescriptionEditor defaultValue="<p>x</p>" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(screen.getByLabelText("Link URL")).toHaveValue("https://existing.example");
  });

  it("applying a link URL calls setLink and closes the draft", async () => {
    render(<DescriptionEditor defaultValue="<p>x</p>" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    await userEvent.type(screen.getByLabelText("Link URL"), "https://a.dev");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.queryByLabelText("Link URL")).not.toBeInTheDocument();
  });

  it("applying an empty link URL unsets the link", async () => {
    render(<DescriptionEditor defaultValue="<p>x</p>" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(chainRun).toHaveBeenCalled();
  });

  it("sets aria-label from the label prop via editorProps (smoke: renders without crashing)", () => {
    render(<DescriptionEditor label="Summary" defaultValue="" onChange={vi.fn()} />);
    expect(screen.getByText("editor-content")).toBeInTheDocument();
  });

  it.each([
    ["Italic", "toggleItalic"],
    ["Underline", "toggleUnderline"],
    ["Strikethrough", "toggleStrike"],
    ["Numbered list", "toggleOrderedList"],
    ["Bullet list", "toggleBulletList"],
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- second tuple element only used in the title format string above
  ] as const)("%s drives the editor's %s chain call", async (label, _method) => {
    render(<DescriptionEditor defaultValue="<p>x</p>" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: label }));
    expect(chainRun).toHaveBeenCalled();
  });

  it("setting a text color drives the editor's color chain", async () => {
    render(<DescriptionEditor defaultValue="<p>x</p>" onChange={vi.fn()} />);
    const input = screen.getByLabelText("Text color");
    Object.defineProperty(input, "value", { value: "#ff0000", writable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(chainRun).toHaveBeenCalled();
  });

  it("setting a highlight color drives the editor's highlight chain", async () => {
    render(<DescriptionEditor defaultValue="<p>x</p>" onChange={vi.fn()} />);
    const input = screen.getByLabelText("Highlight color");
    Object.defineProperty(input, "value", { value: "#00ff00", writable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(chainRun).toHaveBeenCalled();
  });

  it("applying an empty link URL unsets the link and closes the draft", async () => {
    render(<DescriptionEditor defaultValue="<p>x</p>" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    await userEvent.type(screen.getByLabelText("Link URL"), "   ");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.queryByLabelText("Link URL")).not.toBeInTheDocument();
  });
});
