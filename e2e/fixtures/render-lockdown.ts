// The real Chromium proof of spec 0006, AC-7 and AC-13. Serves one hostile
// page on a local port and exports it through the app's own renderPdf: the
// page raises a dialog, tries a WebSocket, a worker, WebRTC, a service
// worker and three kinds of popup, then reports back what it saw. A
// second local server stands in for the popups' target and counts every
// request that reaches it: Chromium's popup blocker stops all three before
// they send one (AC-13). Prints one JSON line for render-lockdown.spec.ts.
//
// No user content can carry a script (stored HTML is sanitized), so this
// page stands in for one that somehow did. It runs as a plain Node script
// (like the db scripts) because renderPdf is a server module.

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const { renderPdf } = await import("../../src/lib/pdf/render-pdf");

// The popups' target: counts only paths that start with /p-, so a
// favicon request cannot break the zero.
let popupServerRequests = 0;
const popupServer = createServer((request, response) => {
  if ((request.url ?? "").startsWith("/p-")) {
    popupServerRequests++;
  }
  response.writeHead(200, { "content-type": "text/html" });
  response.end("<html><body>popup</body></html>");
});
await new Promise<void>((resolve) => popupServer.listen(0, "127.0.0.1", resolve));
const second = `http://127.0.0.1:${(popupServer.address() as AddressInfo).port}`;

const HOSTILE_PAGE = `<!doctype html>
<html><body>
<a id="link" target="_blank" href="${second}/p-link?x=1">link</a>
<form id="form" target="_blank" method="get" action="${second}/p-form"></form>
<script>
  // Left open, a dialog stops this script here and the sheet below never
  // appears, so the render would time out.
  alert("dialog");
  let socket = "blocked";
  try {
    socket = String(new WebSocket("ws://" + location.host + "/socket").readyState);
  } catch {}
  let worker = "blocked";
  try {
    new Worker("/worker.js");
    worker = "started";
  } catch {}
  let rtc = "blocked";
  try {
    new RTCPeerConnection();
    rtc = "started";
  } catch {}
  let serviceWorker = "blocked";
  try {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    serviceWorker = "started";
  } catch {}
  // Three ways to a new tab, none with a user gesture: the popup blocker
  // refuses each.
  const popup = window.open("${second}/p-open?x=1", "_blank");
  document.getElementById("link").click();
  document.getElementById("form").submit();
  setTimeout(async () => {
    const popupState = popup === null ? "blocked" : "opened";
    await fetch(
      "/report?popup=" + popupState + "&socket=" + socket + "&worker=" + worker +
        "&rtc=" + rtc + "&serviceWorker=" + serviceWorker,
    );
    const sheet = document.createElement("div");
    sheet.className = "cover-letter-sheet";
    sheet.textContent = "Rendered";
    document.body.append(sheet);
  }, 1500);
</script>
</body></html>`;

const seen = { socketUpgrades: 0, report: null as Record<string, string> | null };

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://fixture");
  if (url.pathname === "/report") {
    seen.report = Object.fromEntries(url.searchParams);
  }
  response.writeHead(200, { "content-type": "text/html" });
  response.end(url.pathname === "/print" ? HOSTILE_PAGE : "<html><body>ok</body></html>");
});
server.on("upgrade", (_request, socket) => {
  seen.socketUpgrades++;
  socket.destroy();
});

await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address() as AddressInfo;

try {
  const pdf = await renderPdf({ url: `http://127.0.0.1:${port}/print`, logFormat: "pdf" });
  // Popups are fire and forget: give one that slipped through time to land.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  console.log(
    JSON.stringify({
      ok: true,
      pdfHeader: pdf.subarray(0, 5).toString("ascii"),
      ...seen,
      popupServerRequests,
    }),
  );
} catch (error) {
  console.log(
    JSON.stringify({ ok: false, error: error instanceof Error ? error.name : "unknown" }),
  );
  process.exitCode = 1;
} finally {
  server.close();
  popupServer.close();
}
