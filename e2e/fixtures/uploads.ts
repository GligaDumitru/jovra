import type { Page } from "@playwright/test";

// A PDF a little over the 4,000,000 byte upload cap (spec 0005, AC-1), with
// a real signature so only its size is wrong.
export function oversizedPdf() {
  const buffer = Buffer.alloc(4_000_001);
  buffer.write("%PDF-1.7\n", "latin1");
  return { name: "too-big.pdf", mimeType: "application/pdf", buffer };
}

// Counts Server Action requests (a POST carrying the `next-action` header),
// so a spec can show a dialog refused a file without sending it.
export function countActionRequests(page: Page) {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      counter.count += 1;
    }
  });
  return counter;
}
