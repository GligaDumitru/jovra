// The rich text editor (Tiptap and ProseMirror) is its own chunk, kept out
// of the builder's first load (spec 0010, AC-3). One promise per page: the
// preload in BuilderShell and every DescriptionField share it.

export const EDITOR_RETRY_DELAY_MS = 1000;

// Spec 0010, AC-5: a failed load is retried once after a second, then the
// error stands. The caller caches the result, so a load that failed twice
// stays failed until the page reloads.
export async function loadWithRetry<T>(
  load: () => Promise<T>,
  delayMs = EDITOR_RETRY_DELAY_MS,
): Promise<T> {
  try {
    return await load();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return load();
  }
}

let editorModule: Promise<typeof import("./description-editor")> | undefined;

export function loadDescriptionEditor() {
  editorModule ??= loadWithRetry(() => import("./description-editor"));
  return editorModule;
}
