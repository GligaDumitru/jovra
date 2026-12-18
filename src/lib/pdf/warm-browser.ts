import "server-only";

import { BROWSER_CLOSE_MS, closeWithin, type KillableBrowser, killProcess } from "./browser-close";

// One Chromium per server instance, reused across PDF exports (spec 0009,
// AC-8). A cold launch costs seconds on Vercel; each export gets its own
// browser context instead (render-pdf.ts), so exports never share cookies.

// After this many renders a browser takes no new render and closes once
// its running renders finish, so a slow leak inside Chromium cannot grow
// for the whole life of an instance.
export const RENDERS_PER_BROWSER = 50;
// A browser with no render for this long closes, giving its memory back.
export const BROWSER_IDLE_MS = 5 * 60_000;

export type WarmableBrowser = KillableBrowser & {
  readonly connected: boolean;
  once(event: "disconnected", handler: () => void): unknown;
};

type Entry = {
  ready: Promise<WarmableBrowser>;
  browser?: WarmableBrowser;
  renders: number;
  active: number;
  retiring: boolean;
  // Disconnected, killed, failed to launch, or closing: never handed out again.
  dead: boolean;
  closing: boolean;
  idleTimer?: ReturnType<typeof setTimeout>;
};

// Kept on globalThis like src/lib/db.ts: the build loads this module once
// for pages and once for route handlers, so module state is not shared.
declare global {
  var __jovraWarmBrowser: Entry | null | undefined;
}

export type BrowserLease<B> = {
  browser: B;
  // Ends this render's hold on the browser. Safe to call twice.
  release(): void;
  // Kills the whole browser: any other render on it fails.
  kill(): void;
};

function clearIdle(entry: Entry) {
  clearTimeout(entry.idleTimer);
  entry.idleTimer = undefined;
}

function detach(entry: Entry) {
  if (globalThis.__jovraWarmBrowser === entry) {
    globalThis.__jovraWarmBrowser = null;
  }
}

function shutdown(entry: Entry) {
  if (entry.closing) {
    return;
  }
  entry.closing = true;
  entry.dead = true;
  clearIdle(entry);
  detach(entry);
  void entry.ready.then(
    async (browser) => {
      const outcome = await closeWithin(() => browser.close(), BROWSER_CLOSE_MS);
      if (outcome !== "closed") {
        killProcess(browser);
      }
    },
    () => {},
  );
}

function kill(entry: Entry) {
  entry.dead = true;
  clearIdle(entry);
  detach(entry);
  if (entry.browser) {
    killProcess(entry.browser);
    void entry.browser.close().catch(() => {});
  }
}

// Called when a render lets go: a retiring or dead browser closes once its
// last render ends; a healthy one starts its idle countdown.
function settle(entry: Entry) {
  if (entry.active > 0) {
    return;
  }
  if (entry.retiring || entry.dead) {
    shutdown(entry);
    return;
  }
  clearIdle(entry);
  entry.idleTimer = setTimeout(() => {
    if (entry.active === 0) {
      shutdown(entry);
    }
  }, BROWSER_IDLE_MS);
  entry.idleTimer.unref?.();
}

function isUsable(entry: Entry) {
  return !entry.dead && !entry.retiring && (entry.browser?.connected ?? true);
}

function start(launch: () => Promise<WarmableBrowser>): Entry {
  const entry: Entry = {
    ready: Promise.resolve(null as never),
    renders: 0,
    active: 0,
    retiring: false,
    dead: false,
    closing: false,
  };
  entry.ready = launch().then(
    (browser) => {
      entry.browser = browser;
      browser.once("disconnected", () => {
        entry.dead = true;
        clearIdle(entry);
        detach(entry);
      });
      return browser;
    },
    (error: unknown) => {
      entry.dead = true;
      detach(entry);
      throw error;
    },
  );
  // Each caller awaits ready itself; this only keeps a failed launch from
  // being reported as unhandled when the render that asked for it is gone.
  entry.ready.catch(() => {});
  return entry;
}

// Hands out this instance's browser, launching it first when there is none
// or the current one cannot take a render. Launch is single flight: every
// caller that arrives while it runs awaits the same promise (spec 0009,
// AC-8). The count and the push happen before any await, so two renders on
// one instance never start two browsers.
export async function acquireBrowser<B extends WarmableBrowser>(
  launch: () => Promise<B>,
): Promise<BrowserLease<B>> {
  let entry = globalThis.__jovraWarmBrowser ?? null;
  if (entry && !isUsable(entry)) {
    detach(entry);
    if (entry.active === 0) {
      shutdown(entry);
    }
    entry = null;
  }
  if (!entry) {
    entry = start(launch);
    globalThis.__jovraWarmBrowser = entry;
  }

  const held = entry;
  held.renders += 1;
  held.active += 1;
  clearIdle(held);
  if (held.renders >= RENDERS_PER_BROWSER) {
    held.retiring = true;
    detach(held);
  }

  let browser: WarmableBrowser;
  try {
    browser = await held.ready;
  } catch (error) {
    held.active -= 1;
    throw error;
  }

  let released = false;
  return {
    browser: browser as B,
    release() {
      if (released) {
        return;
      }
      released = true;
      held.active -= 1;
      settle(held);
    },
    kill() {
      kill(held);
    },
  };
}
