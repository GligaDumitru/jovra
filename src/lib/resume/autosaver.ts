import { toast } from "@/components/ui/toast";
import type { UiText } from "@/lib/i18n/ui-text-context";
import { sameSection } from "@/lib/resume/section-compare";
import type { CheckedSection, SectionConflict } from "@/lib/resume/section-versions";

const AUTOSAVE_DELAY_MS = 800;

// One well-known id, shared by every autosave on the page — adding a toast
// with an id that already exists updates it in place (Base UI's own
// behavior) instead of stacking a new toast per section.
const AUTOSAVE_TOAST_ID = "autosave";

export type AutosaveResult<T> =
  { error?: string; version?: number; conflict?: SectionConflict<T> } | undefined;

export type AutosaveState<T> = {
  // The stored content a refused save came back with, until answered.
  conflict: SectionConflict<T> | null;
  // The answer was refused too: the section changed once more.
  changedAgain: boolean;
  // The answer is on its way.
  resolving: boolean;
};

// What changes from render to render, handed in again after each one.
export type AutosaveInputs<T> = {
  value: T;
  save: (value: T, expectedVersion: number) => Promise<AutosaveResult<T>>;
  // `useUiText("Builder")`.
  text: UiText;
  // Puts "load newer" content into the form.
  onLoad?: (value: T) => void;
  // A single click choice: sent at once, so a quick reload keeps it. Typing
  // and dragging wait for a pause instead.
  sendNow?: boolean;
};

const IDLE = { conflict: null, changedAgain: false, resolving: false };

// Saves one value as it changes (spec 0014). Lives outside React because
// it outlasts a render: a save in flight, its answer and the next one to
// send all happen between renders, and after the page is hidden.
//
// One save runs at a time, and the latest value goes out when it ends. With
// `section` the save is checked: it carries the version it started from, a
// refusal opens a conflict, and nothing more is sent until that is answered.
export function createAutosaver<T>(
  first: AutosaveInputs<T>,
  section?: CheckedSection,
  initialVersion = 0,
) {
  let { value, save, text, onLoad, sendNow } = first;
  let version = initialVersion;
  // What the database is known to hold. Null after a save that threw, since
  // it may or may not have landed.
  let saved: { value: T } | null = { value };
  // Sent, but the answer never came. One of these coming back in a refusal
  // is this tab's own save, not someone else's.
  let unconfirmed: T[] = [];
  // The newer content while "load newer" is storing it.
  let loading: { value: T } | null = null;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let state: AutosaveState<T> = IDLE;
  const listeners = new Set<() => void>();

  const same = (a: T, b: T) =>
    section ? sameSection(section, a, b) : JSON.stringify(a) === JSON.stringify(b);

  function setState(next: AutosaveState<T>) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  function clearTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function showSaved() {
    failed = false;
    toast.add({
      id: AUTOSAVE_TOAST_ID,
      type: "success",
      title: text("autosave.saved"),
      timeout: 1500,
    });
  }

  // Never dismisses itself, and says why when the action did: a size cap
  // refusal, say, never succeeds on a retry.
  function showFailed(description?: string) {
    failed = true;
    toast.add({
      id: AUTOSAVE_TOAST_ID,
      type: "error",
      title: text("autosave.failed"),
      description,
      timeout: 0,
    });
  }

  // Its own toast, so another section's "saved" cannot replace it.
  const conflictToastId = `conflict-${section}`;

  function showConflict() {
    toast.add({
      id: conflictToastId,
      type: "warning",
      title: text("conflict.toastTitle", { section: text(`conflict.sections.${section}`) }),
      description: text("conflict.toastDescription"),
      timeout: 0,
    });
  }

  function openConflict(conflict: SectionConflict<T>, changedAgain: boolean) {
    failed = false;
    // Earlier sends started from an older version than the one that refused
    // this, so none of them is stored or can still land.
    unconfirmed = [];
    clearTimer();
    toast.close(AUTOSAVE_TOAST_ID);
    showConflict();
    setState({ conflict, changedAgain, resolving: false });
  }

  function closeConflict() {
    toast.close(conflictToastId);
    setState(IDLE);
  }

  function confirm(nextVersion: number, stored: T) {
    version = nextVersion;
    saved = { value: stored };
    // The lost "keep mine" had landed. The newer content still has to go
    // over it, so the conflict stays open and the lost save stays known.
    if (loading && !same(stored, loading.value)) {
      return;
    }
    unconfirmed = [];
    if (state.conflict) {
      closeConflict();
    }
  }

  // True when the stored content is now known, false when the save failed or
  // was refused.
  async function send(sent: T): Promise<boolean> {
    let result: AutosaveResult<T>;
    try {
      result = await save(sent, version);
    } catch {
      unconfirmed.push(sent);
      saved = null;
      showFailed();
      return false;
    }
    if (result?.conflict) {
      const { conflict } = result;
      if ([...unconfirmed, sent, value].some((own) => same(own, conflict.value))) {
        confirm(conflict.version, conflict.value);
        return true;
      }
      openConflict(conflict, state.resolving);
      return false;
    }
    if (result?.error) {
      showFailed(result.error);
      return false;
    }
    confirm(result?.version ?? version, sent);
    return true;
  }

  async function sendUntilSaved() {
    for (;;) {
      if (saved && same(value, saved.value)) {
        showSaved();
        return;
      }
      const sent = value;
      const landed = await send(sent);
      // Typed since: its own delay is running and will send it.
      if (timer) {
        return;
      }
      if (!landed && (state.conflict || same(value, sent))) {
        return;
      }
    }
  }

  function start(run = sendUntilSaved): Promise<void> {
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  }

  // Stores the newer content over a "keep mine" that may have landed. The
  // form keeps the person's own text until that is confirmed.
  async function storeNewer(newer: T) {
    loading = { value: newer };
    await start(async () => {
      while (state.conflict && (await send(newer))) {
        // Only the lost save was confirmed: the newer content goes again.
      }
    });
    loading = null;
    if (state.conflict) {
      setState({ ...state, resolving: false });
      return;
    }
    // After the run has ended, so the form's new value is not a new edit.
    value = newer;
    onLoad?.(newer);
    showSaved();
  }

  // Sends a waiting value now, and resolves when nothing is in flight.
  async function flush() {
    while (timer || running) {
      clearTimer();
      await start();
    }
  }

  // Before something reads the database or reloads the page: also tries a
  // failed save once more, and says why the value is still not stored.
  async function settle(): Promise<"conflict" | "failed" | null> {
    if (failed && !timer && !running && !state.conflict) {
      void start();
    }
    await flush();
    if (state.conflict) {
      return "conflict";
    }
    return failed ? "failed" : null;
  }

  return {
    section,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    update(inputs: AutosaveInputs<T>) {
      ({ value, save, text, onLoad, sendNow } = inputs);
    },

    // The value's content changed, or the page is shown again.
    edited() {
      if (state.conflict) {
        return;
      }
      if (!timer && !running && saved && same(value, saved.value)) {
        // Back to the stored text after a refused edit: nothing is unsaved.
        if (failed) {
          showSaved();
        }
        return;
      }
      clearTimer();
      // timeout: 0 until the real result is known, so it can't disappear
      // on a slow connection before the outcome is settled.
      toast.add({
        id: AUTOSAVE_TOAST_ID,
        type: "loading",
        title: text("autosave.saving"),
        timeout: 0,
      });
      if (sendNow) {
        void start();
        return;
      }
      timer = setTimeout(() => {
        timer = null;
        void start();
      }, AUTOSAVE_DELAY_MS);
    },

    settle,

    // The page came on screen, maybe again: a conflict left open is still
    // open, so its toast is back too.
    shown() {
      if (state.conflict) {
        showConflict();
      }
    },

    // The page was left. The toast would point at a banner that is gone.
    left() {
      if (state.conflict) {
        toast.close(conflictToastId);
      }
      void flush();
    },

    loadNewer() {
      const { conflict } = state;
      if (!conflict || state.resolving) {
        return;
      }
      if (unconfirmed.length === 0) {
        confirm(conflict.version, conflict.value);
        onLoad?.(conflict.value);
        return;
      }
      // A "keep mine" whose answer was lost may be what is stored now, so
      // the newer content is sent before the form shows it.
      version = conflict.version;
      setState({ ...state, resolving: true });
      void storeNewer(conflict.value);
    },

    async keepMine() {
      const { conflict } = state;
      if (!conflict || state.resolving) {
        return;
      }
      // The version the banner is about: a write since then refuses this
      // save too. What is stored is not what this tab holds, so it is sent
      // even if the text matches an older save.
      version = conflict.version;
      saved = null;
      setState({ ...state, resolving: true });
      await start();
      if (state.resolving) {
        setState({ ...state, resolving: false });
      }
    },
  };
}
