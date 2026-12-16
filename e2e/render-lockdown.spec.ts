import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { expect, test } from "./fixtures/test";

import { serverEnv } from "./server-env";

// Spec 0006, AC-7 and AC-13, in a real Chromium: a page that raises a
// dialog, opens a WebSocket, a worker, WebRTC, a service worker and three
// kinds of popup still exports: the dialog is dismissed, no socket,
// worker, peer connection or service worker can be created, and the popup
// blocker stops every popup before it sends a request. See
// fixtures/render-lockdown.ts.

const run = promisify(execFile);

test("the export browser dismisses dialogs, blocks sockets and popups, and still renders", async () => {
  test.setTimeout(90_000);

  const { stdout } = await run(
    process.execPath,
    [
      "--conditions=react-server",
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      "--import",
      "./scripts/baseline/register.mjs",
      "e2e/fixtures/render-lockdown.ts",
    ],
    { env: { ...process.env, ...serverEnv }, timeout: 80_000 },
  );
  const result = JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}");

  // Rendered at all: the dialog did not stop the page's script.
  expect(result.ok).toBe(true);
  expect(result.pdfHeader).toBe("%PDF-");
  // No WebSocket or worker can even be created, and no socket reached the
  // server.
  expect(result.report?.socket).toBe("blocked");
  expect(result.report?.worker).toBe("blocked");
  // Nor a WebRTC peer connection or a service worker registration.
  expect(result.report?.rtc).toBe("blocked");
  expect(result.report?.serviceWorker).toBe("blocked");
  expect(result.socketUpgrades).toBe(0);
  // The popup blocker refused window.open, a scripted link click and a
  // scripted form submit: none of them reached the second server.
  expect(result.report?.popup).toBe("blocked");
  expect(result.popupServerRequests).toBe(0);
});
