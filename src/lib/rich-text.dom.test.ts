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

  it("rewrites an upper case RGB( colour too", () => {
    expect(hexStyleColors('<p><span style="color: RGB(255, 0, 0);">x</span></p>')).toBe(
      '<p><span style="color: #ff0000;">x</span></p>',
    );
  });

  it("pads single digit channels and clamps values over 255", () => {
    expect(hexStyleColors('<p><span style="color: rgb(1, 2, 300);">x</span></p>')).toBe(
      '<p><span style="color: #0102ff;">x</span></p>',
    );
  });

  // Spec 0007, AC-8: Tiptap reads an older highlight's `data-color` from
  // `style.backgroundColor`, which the browser gives as rgb.
  it("rewrites an rgb data-color to hex", () => {
    expect(hexStyleColors('<p><mark data-color="rgb(255, 255, 0)">x</mark></p>')).toBe(
      '<p><mark data-color="#ffff00">x</mark></p>',
    );
  });

  it("keeps data-color as hex when the editor loads a style only highlight", () => {
    editor = new Editor({
      extensions: [StarterKit, TextStyle, Color, Highlight.configure({ multicolor: true })],
      content: '<p><mark style="background-color:#ff0">x</mark></p>',
    });

    const html = hexStyleColors(editor.getHTML());
    const dataColor = /data-color="(#[0-9a-f]{3,8})"/i.exec(html)?.[1];
    expect(dataColor).toBeDefined();
    expect(sanitizeHtml(html)).toContain(`data-color="${dataColor}"`);
    expect(cleanHtml(html)).toContain(`data-color="${dataColor}"`);
  });

  // Accepted: no picker writes a semi transparent colour, so `rgba(` is
  // left as it is and the server wall then drops it.
  it("leaves an rgba colour as it is, and the server wall drops it", () => {
    const html = '<p><span style="color: rgba(255, 0, 0, 0.5);">x</span></p>';
    expect(hexStyleColors(html)).toBe(html);
    expect(sanitizeHtml(hexStyleColors(html))).toBe("<p><span>x</span></p>");
  });
});
