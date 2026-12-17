import { expect, test } from "./fixtures/test";

import { E2E_BUILDER_USER } from "./env";

// The app shipped with no security response headers. These assert both
// halves of that fix: that the headers are actually present on a real
// response, and — the part that matters more — that the CSP they carry
// does not break the app it is protecting.

const EXPECTED = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
};

// A page, a route handler and the print page Chromium renders for export
// (spec 0008, AC-7). Headers only, not status: signed out, the session
// endpoint answers 200 with null and /print/resume answers 404 (no resume),
// and both still carry the full set.
for (const path of ["/", "/api/auth/session", "/print/resume"]) {
  test(`${path} carries the full security header set`, async ({ request }) => {
    const headers = (await request.get(path, { maxRedirects: 0 })).headers();

    for (const [name, value] of Object.entries(EXPECTED)) {
      expect(headers[name], name).toBe(value);
    }
    expect(headers["strict-transport-security"]).not.toContain("preload");

    const csp = headers["content-security-policy"] ?? "";
    expect(csp, "content-security-policy").toContain("default-src 'self'");
    // `script-src 'unsafe-inline'` is an accepted risk (spec 0004). This
    // pins it exactly, so any change to it fails here on purpose.
    const scriptSrc = csp
      .split(";")
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith("script-src "));
    expect(scriptSrc).toBe("script-src 'self' 'unsafe-inline'");
    // No CSP reporting route exists (spec 0008, Follow-up).
    expect(csp).not.toMatch(/report-uri|report-to/);
  });
}

test("the CSP denies framing and restricts where content may come from", async ({ request }) => {
  const csp = (await request.get("/")).headers()["content-security-policy"];

  // Clickjacking the builder out of a real user's session is what
  // frame-ancestors prevents.
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("form-action 'self'");
  // Stored HTML is rendered raw, so the value of the CSP here is that
  // injected markup still cannot reach an attacker's origin.
  expect(csp).toContain("connect-src 'self'");
  // Resume photos legitimately come from the blob store.
  expect(csp).toContain("public.blob.vercel-storage.com");
});

// A CSP that silently blocks the app's own scripts or styles is worse
// than no CSP, and the failure is invisible in a header assertion.
test("the builder loads and works with no CSP violations reported", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    if (!/content security policy|refused to (load|execute|connect|apply)/i.test(text)) {
      return;
    }
    // /_vercel/insights and /_vercel/speed-insights are served by the
    // platform, not by this app. Outside Vercel they 404 with a text/plain
    // body, which X-Content-Type-Options then correctly refuses to run —
    // a local artefact of `next start`, not a policy problem.
    if (text.includes("/_vercel/")) {
      return;
    }
    violations.push(text);
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_BUILDER_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_BUILDER_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/builder");
  await expect(page.getByLabel("Full name")).toBeVisible();

  // An autosave round-trip, so connect-src is exercised rather than just
  // the initial document load — a CSP that blocks the Server Action POST
  // would leave the page looking fine and silently stop saving.
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
    { timeout: 15_000 },
  );
  await page.getByLabel("Full name").fill("CSP Smoke Test");
  await page.getByLabel("Full name").blur();
  await saved;

  expect(violations).toEqual([]);
});

// These pages carry a live single-use token in their query string
// until the client strips it. Site-wide, strict-origin-when-cross-origin
// still sends the full URL as the Referer of *same-origin* subresource
// requests, which is enough to put a working token in an access log.
for (const path of ["/login-link", "/reset-password", "/verify-email"]) {
  test(`${path} sends no referrer at all`, async ({ request }) => {
    const response = await request.get(`${path}?token=not-a-real-token`);

    expect(response.status()).toBe(200);
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  });
}

// No token here, but an email address, and on the second a name too.
for (const path of [
  "/link-account?email=a%40b.test",
  "/builder/new/finish?name=A&email=a%40b.test",
]) {
  test(`${path.split("?")[0]} sends no referrer at all`, async ({ request }) => {
    // The finish page only ever redirects, so look at its own response.
    const response = await request.get(path, { maxRedirects: 0 });

    expect(response.status()).toBeLessThan(400);
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  });
}

test("every other page keeps the site-wide referrer policy", async ({ request }) => {
  const response = await request.get("/login");

  expect(response.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});
