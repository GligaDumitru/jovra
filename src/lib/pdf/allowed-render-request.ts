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
// tested without launching a browser — the blob hostname pin is passed in
// rather than read from env here for the same reason.

const BLOB_HOSTNAME = /^[a-z0-9][a-z0-9-]*\.public\.blob\.vercel-storage\.com$/;

// Which requests carry the exporting user's cookies. Only the app's own
// origin does: render-pdf.ts attaches them per request instead of as a
// blanket extra header, so nothing else the page fetches ever sees them.
export function isSameOriginRequest(requestUrl: string, pageOrigin: string): boolean {
  try {
    return new URL(requestUrl).origin === new URL(pageOrigin).origin;
  } catch {
    return false;
  }
}

export function isAllowedRenderRequest(
  requestUrl: string,
  pageOrigin: string,
  // The deployment's own blob store hostname, when it is configured
  // (env.BLOB_PUBLIC_HOSTNAME). Unset, any Vercel Blob public host is
  // accepted — which is the shape of the URL this app can produce, but
  // not proof it is *this* app's store.
  allowedBlobHostname?: string,
): boolean {
  // Puppeteer's own navigation bookkeeping.
  if (requestUrl === "about:blank") {
    return true;
  }
  // Inlined assets never leave the process.
  if (requestUrl.startsWith("data:") || requestUrl.startsWith("blob:")) {
    return true;
  }

  let target: URL;
  try {
    target = new URL(requestUrl);
    // An unparseable page origin means nothing can be judged same-origin,
    // so refuse everything rather than fall through to the blob branch.
    new URL(pageOrigin);
  } catch {
    return false;
  }

  if (isSameOriginRequest(requestUrl, pageOrigin)) {
    return true;
  }

  if (target.protocol !== "https:") {
    return false;
  }

  return allowedBlobHostname
    ? target.hostname === allowedBlobHostname
    : BLOB_HOSTNAME.test(target.hostname);
}
