"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, type ComponentProps } from "react";

import { EditorLoadBoundary } from "@/components/builder/editor-load-boundary";
import { loadDescriptionEditor } from "@/components/builder/load-description-editor";
import { ReadOnlyDescription } from "@/components/builder/read-only-description";

type EditorProps = ComponentProps<
  Awaited<ReturnType<typeof loadDescriptionEditor>>["DescriptionEditor"]
>;

// next/dynamic renders `loading` with no props of its own, inside this
// field's tree, so the stand in reads the field's props from here.
const FieldProps = createContext<EditorProps | null>(null);

function LoadingDescription() {
  const props = useContext(FieldProps);
  return props ? <ReadOnlyDescription {...props} /> : null;
}

const LiveEditor = dynamic(
  () => loadDescriptionEditor().then((module) => module.DescriptionEditor),
  { ssr: false, loading: LoadingDescription },
);

// What the employment, education and custom section forms render for a
// description (spec 0010, AC-3 to AC-5): the read only stand in until the
// editor chunk arrives, then the live editor with the same props. If the
// chunk fails twice, the stand in stays with a note under it.
export function DescriptionField({
  loadFailedLabel,
  ...props
}: EditorProps & { loadFailedLabel: string }) {
  return (
    <FieldProps value={props}>
      <EditorLoadBoundary
        fallback={
          <div className="flex flex-col gap-1.5">
            <ReadOnlyDescription {...props} />
            <p role="status" className="t-caption text-destructive">
              {loadFailedLabel}
            </p>
          </div>
        }
      >
        <LiveEditor {...props} />
      </EditorLoadBoundary>
    </FieldProps>
  );
}
