"use client";

import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Link from "@tiptap/extension-link";
import { TextStyle } from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { hexStyleColors } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

function ToolbarButton({
  active,
  onClick,
  children,
  label,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label: string;
}) {
  return (
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      size="icon-sm"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
    >
      {children}
    </Button>
  );
}

// Uncontrolled: Tiptap doesn't re-render on every keystroke, so the parent
// form owns the value and autosaves from there. Content is set once at
// mount — a caller pushing in a new value from outside should remount via
// a changing `key` prop rather than syncing `defaultValue`.
export function DescriptionEditor({
  id,
  label,
  defaultValue,
  onChange,
  placeholder,
}: {
  // Set on the contenteditable element via editorProps.attributes, paired
  // with a sibling <Label htmlFor={id}>.
  id?: string;
  // A contenteditable div isn't "labelable" — a sibling <label for> alone
  // doesn't reliably become its accessible name, so this is set directly.
  label?: string;
  defaultValue: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const t = useUiText("Builder.editor");
  const [linkDraftOpen, setLinkDraftOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState("");

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      // openOnClick: false — this is an editing surface, not the rendered
      // resume; clicking a link while writing should place the cursor, not
      // navigate away.
      Link.configure({ openOnClick: false }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
    ],
    content: defaultValue,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        ...(label ? { "aria-label": label } : {}),
        class: "min-h-20 px-3 py-2 t-body outline-none [&_a]:underline",
        ...(placeholder ? { "data-placeholder": placeholder } : {}),
      },
    },
    onUpdate: ({ editor: current }) => onChange(hexStyleColors(current.getHTML())),
  });

  function applyLink() {
    if (!editor) {
      return;
    }
    const url = linkDraft.trim();
    if (url) {
      editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    } else {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    }
    setLinkDraftOpen(false);
    setLinkDraft("");
  }

  function openLinkDraft() {
    setLinkDraft(editor?.getAttributes("link").href ?? "");
    setLinkDraftOpen(true);
  }

  return (
    <div className="rounded-lg border border-border focus-within:ring-3 focus-within:ring-ring/50">
      <div className="flex flex-wrap items-center gap-1 border-b border-border p-1.5">
        <ToolbarButton
          active={editor?.isActive("bold") ?? false}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          label={t("bold")}
        >
          B
        </ToolbarButton>
        <ToolbarButton
          active={editor?.isActive("italic") ?? false}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          label={t("italic")}
        >
          <span className="italic">I</span>
        </ToolbarButton>
        <ToolbarButton
          active={editor?.isActive("underline") ?? false}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          label={t("underline")}
        >
          <span className="underline">U</span>
        </ToolbarButton>
        <ToolbarButton
          active={editor?.isActive("strike") ?? false}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
          label={t("strikethrough")}
        >
          <span className="line-through">S</span>
        </ToolbarButton>
        <ToolbarButton
          active={editor?.isActive("orderedList") ?? false}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          label={t("numberedList")}
        >
          1.
        </ToolbarButton>
        <ToolbarButton
          active={editor?.isActive("bulletList") ?? false}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          label={t("bulletList")}
        >
          •
        </ToolbarButton>
        <ToolbarButton active={linkDraftOpen} onClick={openLinkDraft} label={t("link")}>
          🔗
        </ToolbarButton>
        {/* Native color inputs, not a custom swatch picker — pragmatic for
        a field-level toolbar, still gives real per-selection control. */}
        <label className="t-caption flex size-8 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted">
          A
          <input
            type="color"
            aria-label={t("textColor")}
            className="size-0 opacity-0"
            onChange={(event) => editor?.chain().focus().setColor(event.target.value).run()}
          />
        </label>
        <label className="t-caption flex size-8 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted">
          ▧
          <input
            type="color"
            aria-label={t("highlightColor")}
            className="size-0 opacity-0"
            onChange={(event) =>
              editor?.chain().focus().toggleHighlight({ color: event.target.value }).run()
            }
          />
        </label>
      </div>
      {linkDraftOpen && (
        <div className="flex items-center gap-2 border-b border-border p-2">
          <Input
            value={linkDraft}
            onChange={(event) => setLinkDraft(event.target.value)}
            placeholder="https://…"
            aria-label={t("linkUrl")}
            className="t-body h-8 flex-1"
          />
          <Button type="button" size="sm" onClick={applyLink}>
            {t("apply")}
          </Button>
        </div>
      )}
      <EditorContent
        editor={editor}
        className={cn(
          "t-body",
          "[&_.ProseMirror]:min-h-20 [&_.ProseMirror]:px-3 [&_.ProseMirror]:py-2 [&_.ProseMirror]:outline-none",
        )}
      />
    </div>
  );
}
