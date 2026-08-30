"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  COVER_LETTER_TEMPLATE_IDS,
  type CoverLetterInput,
  type CoverLetterTemplateId,
} from "@/lib/validations/resume";

const TEMPLATE_LABELS: Record<CoverLetterTemplateId, string> = {
  formal: "Formal",
  modern: "Modern",
};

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
      size="sm"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
    >
      {children}
    </Button>
  );
}

// Tiptap doesn't force a React re-render on every keystroke (by design, for
// performance), so this stays a "notify on change" component rather than
// owning autosave itself — the parent holds the actual coverLetter state and
// autosaves from there, same as sectionOrder/customSections in BuilderShell.
export function CoverLetterEditor({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: CoverLetterInput;
  onValuesChange: (value: CoverLetterInput) => void;
}) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: defaultValues.body,
    immediatelyRender: false,
  });

  useEffect(() => {
    if (!editor) {
      return;
    }
    const handler = () =>
      onValuesChange({ templateId: defaultValues.templateId, body: editor.getHTML() });
    editor.on("update", handler);
    return () => {
      editor.off("update", handler);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, defaultValues.templateId]);

  function setTemplateId(next: CoverLetterTemplateId) {
    onValuesChange({ templateId: next, body: editor?.getHTML() ?? defaultValues.body });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        {COVER_LETTER_TEMPLATE_IDS.map((id) => (
          <Button
            key={id}
            type="button"
            variant={defaultValues.templateId === id ? "secondary" : "outline"}
            size="sm"
            onClick={() => setTemplateId(id)}
          >
            {TEMPLATE_LABELS[id]}
          </Button>
        ))}
      </div>

      {/* Resume Builder restyle (docs/restyle-backlog.md, Epic 6): "draft
      body on --document with --border, radius 10, 13px/1.7" — the editing
      surface itself reads as the document, not a generic card. */}
      <div className="rounded-[10px] border border-border bg-document focus-within:ring-3 focus-within:ring-ring/50">
        <div className="flex flex-wrap gap-1 border-b border-border p-2">
          <ToolbarButton
            active={editor?.isActive("bold") ?? false}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            label="Bold"
          >
            B
          </ToolbarButton>
          <ToolbarButton
            active={editor?.isActive("italic") ?? false}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            label="Italic"
          >
            <span className="italic">I</span>
          </ToolbarButton>
          <ToolbarButton
            active={editor?.isActive("bulletList") ?? false}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            label="Bullet list"
          >
            •
          </ToolbarButton>
          <ToolbarButton
            active={editor?.isActive("orderedList") ?? false}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            label="Numbered list"
          >
            1.
          </ToolbarButton>
        </div>
        <EditorContent
          editor={editor}
          className={cn(
            // A literal ink hex, not text-foreground — --document stays
            // paper-white in both themes (never inverts, same rule as the
            // résumé sheet in template-styles.ts), so its text must stay
            // dark too or it goes invisible against it in dark mode.
            "min-h-64 px-4 py-3 text-[13px] leading-[1.7] text-[#171614]",
            "[&_.ProseMirror]:min-h-56 [&_.ProseMirror]:outline-none",
          )}
        />
      </div>
    </div>
  );
}
