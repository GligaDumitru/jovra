# Security Measures and Testing

> Status key: **[Verified]** / **[Partial]** / **[Unverified]** — see `overview.md`. No secret, credential, API key, or connection-string value appears anywhere in this document — only environment-variable **names** and the mechanisms around them are described.

## Part 1: Security

### 1.1 Authentication

NextAuth v5 (beta) handles authentication with a JWT session strategy (no database sessions). Four providers are configured:

- **GitHub OAuth**.
- **Password-based Credentials** — validates email/password, requires a verified email and an existing password hash, verified via bcrypt comparison.
- **Magic login-link Credentials** — a token-based passwordless sign-in.
- **An internal "onboarding-claim" provider** — trusts a bare email with no further proof, but is only ever reachable immediately after a separate step has already atomically confirmed that email was just newly claimed in the same request; it is not a general-purpose authentication path.

[Verified]

A `jwt` callback re-reads the user record from the database on every token check (not only at sign-in), because the application has no client-side session hook — this ensures a profile edit (e.g., a changed display name) is reflected without waiting for the token to naturally expire. [Verified]

### 1.2 Account Linking

If a visitor signs in with GitHub using an email address that already has a password-based account not yet linked to that GitHub identity, the system does **not** silently merge the two accounts. It stores a time-limited (10-minute) pending-link state and requires the user to confirm their existing password (or, for a passwordless account, use the magic-link path instead) before the identities are actually linked. [Verified]

### 1.3 Password and Token Handling

- Passwords are hashed with bcrypt at 12 salt rounds; only the hash is ever stored (field name `passwordHash`, never a plaintext password field). [Verified]
- Email verification, password reset, and login-link tokens are all generated as 256-bit cryptographically random values. **Only a SHA-256 hash of each token is stored in the database** — the raw value exists only momentarily, embedded in the one outbound email. This means a database leak alone cannot be used to forge a valid activation/reset/login link. [Verified]
- Token expiry windows: email verification 24 hours, password reset 1 hour, login link 10 minutes. [Verified]
- Login-link requests are rate-limited by a 60-second resend cooldown per user. **No equivalent cooldown exists for password-reset requests** — this is a confirmed asymmetry in the current implementation, not an unexamined gap. [Partial]
- Password-reset requests respond identically whether or not the target email has an account (and email-delivery errors are swallowed rather than surfaced), specifically to prevent account enumeration via the reset flow. [Verified]

### 1.4 Authorization (Ownership Checks)

Every resume-mutating or resume-reading operation scopes its database query by a user/anonymous identifier taken from the server-side session or signed cookie — never from a client-supplied parameter. Concrete confirmed examples: resume duplication, the "active resume" lookup used by every export route and AI action, and the profile read/update endpoint, all derive their identity filter from the session, not from request input. This is the mechanism that prevents one user from mutating or reading another user's resume by guessing or supplying a different resume ID. [Verified]

Two differently-named helper functions exist for enforcing this (`requireUser()`, which returns `null` on failure and leaves the caller to handle it, and `requireSignedInUserId()`, which throws) — the codebase does not have one single unified "require authentication" helper, though both achieve the same goal at their respective call sites. [Partial — a minor internal inconsistency, not a vulnerability]

### 1.5 Input Sanitization (XSS Protection)

All rich-text HTML (work/education descriptions, custom-section descriptions, cover-letter body, AI-imported content) is sanitized once, at the moment it is written to the database, using an allowlist-based HTML sanitizer. The allowlist covers only standard formatting tags; links are restricted to `href` only, with the allowed URL schemes limited to `http`, `https`, and `mailto` (explicitly blocking `javascript:`/`data:` URLs); inline styles are restricted to a narrow set of color-related properties, each validated against a strict hex-color pattern. Because sanitization happens at write time rather than at render time, every reader of this data implicitly trusts that this sanitization step was applied on every write path — this is a design characteristic worth noting rather than a defect, since the review confirmed it is applied consistently across all identified write paths (manual entry and AI import alike). [Verified]

### 1.6 Environment Variable Validation

Required environment variables are validated via a Zod schema at application startup, which fails fast with a descriptive error listing any missing/invalid variable **names** if validation fails. The required variables (names only) are: a MongoDB connection string, a NextAuth secret, GitHub OAuth client ID/secret, an email-sending API key and sender address, and the application's own base URL. One AI-related variable is optional, with AI features degrading gracefully (rather than the whole application failing to start) if it's absent. [Verified]

### 1.7 Identified Gaps

The following were checked for directly and confirmed **absent** — these are not areas left unexamined, but specific, deliberate findings worth discussing in a dissertation's security-evaluation section:

- **No Content-Security-Policy or standard security headers** (`X-Frame-Options`, `Strict-Transport-Security`, etc.) are configured anywhere in the Next.js configuration or the application's middleware. [Verified absence]
- **No custom rate-limiting** exists anywhere in the codebase outside the single login-link resend cooldown described above — no middleware, no per-IP or per-user throttling. [Verified absence]
- **No custom CSRF-protection code** was found in the repository; any CSRF protection in place would come from NextAuth's own built-in defaults for its sign-in flows, which this review did not independently verify since that logic lives inside the NextAuth library itself, not this application's own source. [Unverified]

## Part 2: Testing

### 2.1 Unit/Component Testing

- **Framework**: Vitest, with React Testing Library for component tests.
- **Scope**: 109 unit/component test files under `src/`, covering validation schemas, service-layer business logic, hooks, and components. [Verified — exact count via direct file search]
- **Coverage thresholds** are configured and enforced: 90% lines, 90% statements, 85% branches, 90% functions, with explicit, reasoned exclusions (test files themselves, Next.js file-convention entry points like `page.tsx`/`layout.tsx`/`route.ts` — reasoned to be thin composition exercised by the end-to-end suite instead — and a couple of files doing real headless-browser/canvas work with no extractable pure logic). [Verified]

### 2.2 End-to-End Testing

- **Framework**: Playwright, **run against a real production build** (`next build` followed by `next start`) rather than the development server — a deliberate choice, with the project's own comments citing two specific past incidents that only reproduced under a production build and never under `next dev`. [Verified]
- **Scope**: 15 spec files, including both a desktop (Chromium) and a mobile-viewport project (also Chromium-engine, not a second browser engine, to limit CI maintenance burden). [Verified — exact count via direct file search]
- **Test data**: a global setup script seeds a fixed roster of dedicated test user accounts directly into MongoDB before the suite runs (one account per spec file where test isolation matters, e.g., a resume-reordering test uses its own account so geometry assertions can't race against another test's data). [Verified]
- **Coverage areas by spec file** (confirmed by filename and test-title inspection): authentication (standard login/registration and the passwordless/magic-link flow), GitHub account linking, anonymous-visitor onboarding, CV upload/import (both the dashboard and anonymous-homepage paths), the core resume builder (the largest spec file — covering live-preview updates, template switching, text/layout settings, section/entry reordering, collapse-state persistence), mobile-specific builder behavior, dashboard CRUD, resume sharing (including a check that a shared, paginated resume's page count matches the real exported PDF), and the in-builder AI tools panel. [Verified]

### 2.3 Continuous Integration

A GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every pull request and push to the main branch, with two jobs:

- **`build`**: install dependencies, lint, format-check, run the unit test suite, then build the application — all using placeholder (non-production) environment variable values.
- **`e2e`**: installs Playwright's Chromium browser and the Puppeteer Chromium binary (needed to exercise the PDF-export path during testing), runs the full Playwright suite against a real MongoDB service container, and uploads the test report as a build artifact regardless of outcome. One real secret (a Vercel Blob read/write token) is injected for this job specifically, since the photo-upload feature has no meaningful way to be tested without real object storage credentials.

[Verified]
