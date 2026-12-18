// How long a context or browser close may take before the browser process
// is killed (spec 0006, AC-5; spec 0009, AC-8).
export const BROWSER_CLOSE_MS = 5_000;

// The part of a puppeteer Browser that can be stopped, so tests can pass a
// fake.
export type KillableBrowser = {
  close(): Promise<void>;
  process(): { kill(signal?: NodeJS.Signals): boolean } | null;
};

export function killProcess(browser: KillableBrowser) {
  try {
    browser.process()?.kill("SIGKILL");
  } catch {
    // Already gone.
  }
}

export type CloseOutcome = "closed" | "failed" | "timeout";

// close() can hang on a wedged browser. This says whether it finished, threw,
// or was still running at the bound; the caller decides what to kill.
export async function closeWithin(close: () => Promise<void>, ms: number): Promise<CloseOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outcome = await Promise.race([
    close().then(
      () => "closed" as const,
      () => "failed" as const,
    ),
    new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), ms);
    }),
  ]);
  clearTimeout(timer);
  return outcome;
}
