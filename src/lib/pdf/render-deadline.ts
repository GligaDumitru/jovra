import { BROWSER_CLOSE_MS, closeWithin } from "./browser-close";
import { RenderTimeoutError } from "./render-timeout";

// One deadline over the whole PDF render: getting a browser context,
// navigation, the page waits and pdf() (spec 0006, AC-5). The step timeouts
// inside render-pdf.ts stay; this is the ceiling over all of them together.
export const EXPORT_DEADLINE_MS = 45_000;
export { BROWSER_CLOSE_MS };

// One render's hold on the shared browser (spec 0009, AC-8): its own
// context, and how to end it.
export type RenderLease<C> = {
  context: C;
  // Closes this render's context only.
  close(): Promise<void>;
  // Kills the whole browser, for a context close that hangs.
  kill(): void;
  // Gives the browser back once the context is gone.
  release(): void;
};

// Puppeteer's TimeoutError, by name, so this file never loads puppeteer.
function isTimeout(error: unknown) {
  return (
    error instanceof RenderTimeoutError || (error instanceof Error && error.name === "TimeoutError")
  );
}

// Closes the context within the bound. Only a close still running at the
// bound kills the browser (a close that throws means the context is gone
// already), so a hung render never takes a healthy browser down with it
// unless it has to.
async function finish<C>(lease: RenderLease<C>, closeMs: number) {
  const outcome = await closeWithin(() => lease.close(), closeMs);
  if (outcome === "timeout") {
    lease.kill();
  }
  lease.release();
}

export async function withRenderDeadline<C, R>(
  // Given the time left, for puppeteer's own launch `timeout` option, and a
  // signal that aborts at the deadline, so an open stuck on a wedged
  // browser can kill it (nothing else would: it never hands back a lease).
  open: (timeoutMs: number, signal: AbortSignal) => Promise<RenderLease<C>>,
  run: (context: C) => Promise<R>,
  { deadlineMs = EXPORT_DEADLINE_MS, closeMs = BROWSER_CLOSE_MS } = {},
): Promise<R> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new AbortController();
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new RenderTimeoutError();
      expired.abort(error);
      reject(error);
    }, deadlineMs);
  });
  // The race below handles it; this only keeps a lost race from being
  // reported as an unhandled rejection.
  deadline.catch(() => {});

  let lease: RenderLease<C> | undefined;
  try {
    const opening = open(deadlineMs, expired.signal);
    try {
      lease = await Promise.race([opening, deadline]);
    } catch (error) {
      // The deadline won while the context was still opening: one that
      // arrives late is closed on arrival, so it never lives on.
      opening.then(
        (late) => void finish(late, closeMs),
        () => {},
      );
      throw error;
    }

    const running = run(lease.context);
    running.catch(() => {});
    return await Promise.race([running, deadline]);
  } catch (error) {
    throw isTimeout(error) ? new RenderTimeoutError() : error;
  } finally {
    clearTimeout(timer);
    if (lease) {
      await finish(lease, closeMs);
    }
  }
}
