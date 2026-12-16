// The real Chromium proof of spec 0006, AC-7. Serves one hostile page on a
// local port and exports it through the app's own renderPdf: the page
// raises a dialog, tries a WebSocket, a worker, WebRTC, a service worker
// and a popup, then reports back what it saw. Prints one JSON line
// for render-lockdown.spec.ts.
//
// No user content can carry a script (stored HTML is sanitized), so this
// page stands in for one that somehow did. It runs as a plain Node script
// (like the db scripts) because renderPdf is a server module.

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const { renderPdf } = await import("../../src/lib/pdf/render-pdf");

const HOSTILE_PAGE = `<!doctype html>
<html><body>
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
  const popup = window.open("/popup", "_blank");
  setTimeout(async () => {
    const popupClosed = popup === null ? "blocked" : String(popup.closed);
    await fetch(
      "/report?popup=" + popupClosed + "&socket=" + socket + "&worker=" + worker +
        "&rtc=" + rtc + "&serviceWorker=" + serviceWorker,
    );
    const sheet = document.createElement("div");
    sheet.className = "cover-letter-sheet";
    sheet.textContent = "Rendered";
    document.body.append(sheet);
  }, 1500);
</script>
</body></html>`;

const seen = { socketUpgrades: 0, popupLoads: 0, report: null as Record<string, string> | null };

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://fixture");
  if (url.pathname === "/report") {
    seen.report = Object.fromEntries(url.searchParams);
  }
  if (url.pathname === "/popup") {
    seen.popupLoads++;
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
  const pdf = await renderPdf({ url: `http://127.0.0.1:${port}/print` });
  console.log(
    JSON.stringify({ ok: true, pdfHeader: pdf.subarray(0, 5).toString("ascii"), ...seen }),
  );
} catch (error) {
  console.log(
    JSON.stringify({ ok: false, error: error instanceof Error ? error.name : "unknown" }),
  );
  process.exitCode = 1;
} finally {
  server.close();
}
