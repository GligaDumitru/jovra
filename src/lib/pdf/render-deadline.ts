import { RenderTimeoutError } from "./render-timeout";

// One deadline over the whole PDF render: browser launch, navigation, the
// fit wait and pdf() (spec 0006, AC-5). The step timeouts inside
// render-pdf.ts stay; this is the ceiling over all of them together, so a
// render can never hold a Chromium process for longer than this plus the
// close bound.
export const EXPORT_DEADLINE_MS = 45_000;
export const BROWSER_CLOSE_MS = 5_000;

// The part of a puppeteer Browser this needs, so tests can pass a fake.
export type KillableBrowser = {
  close(): Promise<void>;
  process(): { kill(signal?: NodeJS.Signals): boolean } | null;
};

function kill(browser: KillableBrowser) {
  try {
    browser.process()?.kill("SIGKILL");
  } catch {
    // Already gone.
  }
}

// close() can hang on a wedged browser; past the bound, kill the process.
async function closeWithin(browser: KillableBrowser, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const closed = await Promise.race([
    browser.close().then(
      () => true,
      () => false,
    ),
    new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), ms);
    }),
  ]);
  clearTimeout(timer);
  if (!closed) {
    kill(browser);
  }
}

// Puppeteer's TimeoutError, by name, so this file never loads puppeteer.
function isTimeout(error: unknown) {
  return (
    error instanceof RenderTimeoutError || (error instanceof Error && error.name === "TimeoutError")
  );
}

export async function withRenderDeadline<B extends KillableBrowser, R>(
  // Given the time left, for puppeteer's own launch `timeout` option.
  launch: (timeoutMs: number) => Promise<B>,
  run: (browser: B) => Promise<R>,
  { deadlineMs = EXPORT_DEADLINE_MS, closeMs = BROWSER_CLOSE_MS } = {},
): Promise<R> {
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new RenderTimeoutError());
    }, deadlineMs);
  });
  // The race below handles it; this only keeps a lost race from being
  // reported as an unhandled rejection.
  deadline.catch(() => {});

  let browser: B | undefined;
  try {
    const launching = launch(deadlineMs);
    try {
      browser = await Promise.race([launching, deadline]);
    } catch (error) {
      // The deadline won while launch was still running: a browser that
      // arrives late is killed on arrival, so it never lives on.
      launching.then(
        (late) => {
          kill(late);
          void late.close().catch(() => {});
        },
        () => {},
      );
      throw error;
    }

    const running = run(browser);
    running.catch(() => {});
    return await Promise.race([running, deadline]);
  } catch (error) {
    throw isTimeout(error) ? new RenderTimeoutError() : error;
  } finally {
    clearTimeout(timer);
    if (browser) {
      if (expired) {
        kill(browser);
      }
      await closeWithin(browser, closeMs);
    }
  }
}
