"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  memo,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type ComponentProps,
} from "react";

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

type DescriptionFieldProps = EditorProps & {
  // The field's react-hook-form path (for example `items.2.description`).
  // Compared by the memo below: when an entry is removed or moved the
  // index shifts, the field renders again and its stored handler is
  // refreshed, so it never writes to another entry.
  name: string;
  loadFailedLabel: string;
};

// What the employment, education and custom section forms render for a
// description (spec 0010, AC-3 to AC-5): the read only stand in until the
// editor chunk arrives, then the live editor with the same props. If the
// chunk fails twice, the stand in stays with a note under it.
function DescriptionFieldImpl({ loadFailedLabel, onChange, ...field }: DescriptionFieldProps) {
  // The memo ignores `onChange`, so the editor gets one stable handler
  // that calls the latest one (spec 0010, AC-11). react-hook-form binds
  // its Controller handler to `name` only, so it is current whenever
  // `name` is.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  // The form's handler runs in a transition (spec 0010, AC-13):
  // react-hook-form stores the new HTML at once, so `getValues` and the AI
  // rewrite never lag, while the renders it triggers (`useWatch`, the
  // character counter, the builder state, the preview) wait until after
  // the letter paints. Tiptap reports a change from inside the browser's
  // input event, so without this the whole form renders before the paint.
  const handleChange = useCallback(
    (html: string) => startTransition(() => onChangeRef.current(html)),
    [],
  );
  // `name` is only for the memo; the editor doesn't take it.
  const { name: _memoOnly, ...rest } = field;
  void _memoOnly;
  const props = { ...rest, onChange: handleChange };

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

// The editor is uncontrolled: it reads `defaultValue` only on mount, and a
// value from outside (an inserted example, an accepted rewrite) arrives by
// a new `key`. So a new `defaultValue` or `onChange` never needs a render;
// typing in one description re-renders no editor (spec 0010, AC-11).
export const DescriptionField = memo(
  DescriptionFieldImpl,
  (prev, next) =>
    prev.name === next.name &&
    prev.id === next.id &&
    prev.label === next.label &&
    prev.placeholder === next.placeholder &&
    prev.loadFailedLabel === next.loadFailedLabel,
);
