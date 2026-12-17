// @vitest-environment jsdom
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import { TextStyle } from "@tiptap/extension-text-style";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanHtml } from "@/lib/clean-html";
import { hexStyleColors } from "@/lib/rich-text";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));

const { sanitizeHtml } = await import("@/lib/sanitize-html");

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

// What the description editor hands the form: a real Tiptap editor, a
// coloured word and a highlighted word set the way the toolbar sets them.
function toolbarHtml() {
  editor = new Editor({
    extensions: [StarterKit, TextStyle, Color, Highlight.configure({ multicolor: true })],
    content: "<p>RED MARK</p>",
  });
  editor.chain().setTextSelection({ from: 1, to: 4 }).setColor("#ff0000").run();
  editor.chain().setTextSelection({ from: 5, to: 9 }).toggleHighlight({ color: "#ffff00" }).run();
  return editor.getHTML();
}

describe("hexStyleColors", () => {
  it("turns the rgb colours Tiptap emits back into hex, so both cleaners keep them", () => {
    const raw = toolbarHtml();
    // The cause: the browser's CSS parser writes the hex back as rgb.
    expect(raw).toContain("rgb(255, 0, 0)");

    const html = hexStyleColors(raw);
    expect(html).toContain('style="color: #ff0000;"');
    expect(cleanHtml(html)).toBe(
      '<p><span style="color:#ff0000">RED</span> <mark data-color="#ffff00" style="background-color:#ffff00">MARK</mark></p>',
    );
    expect(sanitizeHtml(html)).toBe(
      '<p><span style="color:#ff0000">RED</span> <mark data-color="#ffff00" style="background-color:#ffff00">MARK</mark></p>',
    );
  });

  it("returns HTML with no rgb colour unchanged", () => {
    const html = '<p>A <a href="https://x.com">link</a><br>next</p>';
    expect(hexStyleColors(html)).toBe(html);
  });

  it("never touches text that only looks like a colour", () => {
    const html = '<p>Use rgb(1, 2, 3) or style="color: rgb(1, 2, 3)"</p>';
    expect(hexStyleColors(html)).toBe(html);
  });

  it("pads single digit channels and clamps values over 255", () => {
    expect(hexStyleColors('<p><span style="color: rgb(1, 2, 300);">x</span></p>')).toBe(
      '<p><span style="color: #0102ff;">x</span></p>',
    );
  });
});
