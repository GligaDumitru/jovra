// A resume photo is only ever produced by uploadPhotoAction, which stores
// it in Vercel Blob and keeps the URL the store hands back. Nothing else
// should be able to put a URL in that field — the PDF export renders the
// photo through Puppeteer, so an arbitrary URL there is a server-side
// request the attacker chooses (cloud metadata, internal services), with
// the response rendered into a PDF they then download.
//
// These predicates are the single definition of "a photo URL we created".
// They are deliberately isomorphic (no "server-only"): the Zod schema that
// uses them is imported by client forms as well as by server actions.

// Vercel Blob public URLs are always
// https://<storeId>.public.blob.vercel-storage.com/<pathname>
const BLOB_HOSTNAME = /^[a-z0-9][a-z0-9-]*\.public\.blob\.vercel-storage\.com$/;

// uploadPhotoAction names every blob `resume-photos/<uuid>.jpg`. The
// optional suffix covers photos stored before addRandomSuffix was turned
// off — rejecting those would silently blank out existing users' avatars.
const PHOTO_PATHNAME =
  /^resume-photos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-[A-Za-z0-9]+)?\.jpg$/;

export function isTrustedPhotoUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }
  // Credentials in the authority are a classic way to make a URL read as
  // one host and resolve as another, so reject them outright rather than
  // relying on the hostname check alone.
  if (parsed.username || parsed.password || parsed.port) {
    return false;
  }
  if (!BLOB_HOSTNAME.test(parsed.hostname)) {
    return false;
  }

  return PHOTO_PATHNAME.test(parsed.pathname.replace(/^\//, ""));
}

// The stored pathname is passed straight to Vercel Blob's del() when a
// photo is replaced or removed, so an unconstrained value there deletes
// whatever blob it names.
export function isTrustedPhotoPathname(pathname: string): boolean {
  return PHOTO_PATHNAME.test(pathname);
}
