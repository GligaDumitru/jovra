// Values the app puts in a page's address that Vercel Analytics and Speed
// Insights must never record: emailed link tokens, and the email and name
// carried between the account pages.
const PRIVATE_PARAMS = ["token", "email", "name"];

// Runs on every event before it leaves the browser. The emailed link pages
// also take their token out of the address bar, but only once hydrated, and
// nothing makes the analytics scripts wait for that. Everything else in the
// address stays, campaign tags included.
export function stripPrivateParams<T extends { url: string }>(event: T): T | null {
  let url: URL;
  try {
    url = new URL(event.url);
  } catch {
    // Can't tell what it holds, so it isn't sent.
    return null;
  }
  if (!PRIVATE_PARAMS.some((param) => url.searchParams.has(param))) {
    return event;
  }
  for (const param of PRIVATE_PARAMS) {
    url.searchParams.delete(param);
  }
  return { ...event, url: url.toString() };
}
