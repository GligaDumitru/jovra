// Puppeteer renders a real page from this app, so every subresource it
// fetches is a request made by the server, from inside the deployment's
// network. Anything the page can be made to reference — an image URL in a
// document, a stylesheet, a font — is therefore a server-side request an
// attacker may get to choose.
//
// The photo field was the known instance of that (see
// lib/photo/photo-url.ts). This is the generic control: during export the
// headless browser may only talk to this app's own origin and the blob
// store, so a future field that ends up rendering a URL cannot become the
// next SSRF. Kept pure and separate from render-pdf.ts so it can be
// tested without launching a browser.

const BLOB_HOSTNAME = /^[a-z0-9][a-z0-9-]*\.public\.blob\.vercel-storage\.com$/;

export function isAllowedRenderRequest(requestUrl: string, pageOrigin: string): boolean {
  // Puppeteer's own navigation bookkeeping.
  if (requestUrl === "about:blank") {
    return true;
  }
  // Inlined assets never leave the process.
  if (requestUrl.startsWith("data:") || requestUrl.startsWith("blob:")) {
    return true;
  }

  let target: URL;
  let origin: URL;
  try {
    target = new URL(requestUrl);
    origin = new URL(pageOrigin);
  } catch {
    return false;
  }

  if (target.origin === origin.origin) {
    return true;
  }

  return target.protocol === "https:" && BLOB_HOSTNAME.test(target.hostname);
}
