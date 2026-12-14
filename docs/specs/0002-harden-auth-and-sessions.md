# 0002. Harden auth and sessions in place

**Date**: 2026-12-12
**Status**: In Progress

## Summary

Jovra's sign in code is sound at its core, but a review found 14 gaps, including a form that lets anyone guess passwords without a limit and a GitHub sign in that trusts unverified email addresses. This spec fixes all of them inside the current setup (Auth.js, signed session cookies, MongoDB), with no new service and no database migration. Users will notice little: one extra click to verify an email, a clearer message when they hit a limit, two new security emails, and a fresh sign in at least every 90 days.

## Context

Jovra is live and holds personal data (names, contact details, work history), so a stolen account exposes a real person. An audit in November 2026 fixed the worst problems and left hardening items open. Three belong here: H-1, H-6 and H-7. Reading every auth path again for this spec found more.

Most gaps share one cause: the same rule is written in several places, and one copy was missed. The API routes are rate limited (capped per time window), but the forms call server actions that are not. One token type is used up in a single database step, three others in two.

Sessions are signed cookies (JWT), so the server keeps no list of them. The only way to end one early is the check that runs on each request in `src/auth.ts`, which already reads the user from the database. Any rule about ending sessions has to live there. Auth.js deletes the session cookie when that check throws, which turns a short database failure into a sign out.

The audit scope promises fixes without visible change. Where a fix cannot be invisible, the owner approved the change, and it is listed under Consequences.

**Findings** (from reading the code and the installed Auth.js source, not from attacking a running app):

| ID        | Finding                                                                                                                                                   | Where                                          | Severity | Fixed by            |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | -------- | ------------------- |
| F1        | The link account form checks passwords for any email with no limit, and answers differently for a right and a wrong password even when no link is pending | `linkGithubAccountAction`, `linkGithubAccount` | High     | AC-1, AC-3          |
| F2 (H-6)  | GitHub emails are not checked as verified, so an unverified one could create or attach to another person's account                                        | `src/auth.ts`                                  | High     | AC-5                |
| F3        | A stranger who registered someone's email can complete the real owner's GitHub link with the stranger's password                                          | `signIn` callback, `linkGithubAccount`         | Medium   | AC-7                |
| F4        | Register, forgot password and reset password forms have no limit; only their API copies do                                                                | `src/app/actions/auth.ts`                      | Medium   | AC-2, AC-18         |
| F5        | The signup limit is counted per signed in user, and onboarding signs you in as a new user each time, so every new account brings a new budget             | `claimEmailAction`, `callerKey`                | Medium   | AC-2                |
| F6        | Opening the verification link verifies at once, so a mail scanner can activate an account a stranger registered                                           | `api/auth/verify-email`                        | Medium   | AC-8                |
| F7        | Sessions renew on every visit with no maximum age                                                                                                         | `jwt` callback                                 | Medium   | AC-11               |
| F8        | Failed passwords are limited per IP address only, not per account                                                                                         | credentials provider                           | Medium   | AC-3                |
| F9        | A database failure signs users out. A failed first connection is also remembered, so that server instance stays broken                                    | `jwt` callback, `src/lib/db.ts`                | Medium   | AC-12               |
| F10 (H-1) | Magic link, reset and verification tokens are read and cleared in two steps, so two requests at once can both use one                                     | `src/lib/auth/service.ts`                      | Low      | AC-9                |
| F11 (H-7) | A deleted user keeps a working session                                                                                                                    | `jwt` callback                                 | Low      | AC-10               |
| F12       | GitHub users are found by email, so changing it on GitHub breaks sign in                                                                                  | `signIn` and `jwt` callbacks                   | Low      | AC-6                |
| F13       | Forgot password answers more slowly for a registered email                                                                                                | `forgotPasswordAction`                         | Low      | AC-15               |
| F14       | Passwords are cut at 72 bytes without warning; a reset leaves other links and a linked GitHub in place; the reset page keeps its token in the address bar | several                                        | Low      | AC-13, AC-14, AC-15 |

## Requirements

**User stories**:

- As a Jovra user, I want nobody else to be able to get into my account or claim my email address, so my resume data stays mine.
- As a user who thinks their account was taken over, I want a password reset to shut everyone else out completely.
- As the owner, I want each security event recorded, so I can investigate a report.

**Acceptance criteria**:

- **AC-1**: The link account form checks a password only when that email has a pending, unexpired GitHub link. With none, it returns the existing "linking request has expired" error for every email, registered or not, right password or wrong. Those requests count against the IP limit in AC-2 only, so nobody can use this form to block another person's password login without a pending link.
- **AC-2**: These server actions are limited per IP address, even when the caller is signed in. `signup` bucket (50 per hour): register and onboarding claim. `auth-attempt` bucket (100 per 15 minutes): reset password, verify email, magic link confirm and link account. Forgot password uses the existing email limits (20 per recipient and 200 per IP address, per hour). A refused request in any of these, other than a password attempt (AC-4), shows the existing "Too many requests. Try again in a little while."
- **AC-3**: After 20 failed password attempts for one email address within a 15 minute window, further password attempts for that address are refused until the window ends, even with the right password and from any IP address. The login form and the link account form share this count. Successful sign ins do not count. Magic link and GitHub sign in keep working.
- **AC-4**: A password attempt refused by a limit shows "Too many attempts. Try again in 15 minutes, or sign in with an email link." in the user's language, the same whether or not the account exists.
- **AC-5**: GitHub sign in uses an email only if GitHub marks it as verified. A GitHub identity with no verified email and no linked Jovra account creates and changes nothing, and lands on `/login` with a message in the user's language explaining what to do. If GitHub's email lookup itself failed, the message says GitHub did not respond and to try again.
- **AC-6**: A GitHub identity already linked to an account signs in to that account, whatever email GitHub reports. The account's Jovra email never changes because of it.
- **AC-7**: When GitHub's verified email matches an account whose email was never verified, that account goes to the GitHub user: password removed, earlier sessions ended, the fields in the **Cleared fields** table cleared, email marked verified, GitHub linked, user signed in. A verified account still needs its password or a magic link before linking. `linkGithubAccount` refuses unverified accounts.
- **AC-8**: Opening a verification link changes nothing. It shows a page with a confirm button, and only pressing the button verifies the email. Links already sent keep working until they expire.
- **AC-9**: Magic link, password reset and email verification tokens each work once. Of two requests sent at the same time with one token, exactly one succeeds.
- **AC-10**: A session whose user no longer exists is refused on the next request, and its cookie is cleared.
- **AC-11**: A session ends 90 days after the actual sign in, however often it is used. A session with no recorded sign in time is ended on its next request.
- **AC-12**: When the database cannot be reached during a session check, that check waits at most 5 seconds for a connection, then the request is treated as signed out and the session cookie is kept. Once the database is back, the same cookie works again with no new sign in, including on a server instance whose first connection failed.
- **AC-13**: A password reset ends all earlier sessions, unlinks GitHub, and clears every field in the **Cleared fields** table.
- **AC-14**: Register and reset refuse a password longer than 72 bytes with a clear message. Login accepts passwords exactly as before.
- **AC-15**: Forgot password answers without waiting for the account lookup or the email. The reset and verify pages remove the token from the address bar once loaded, and send no `Referer` header.
- **AC-16**: The account's address gets an email after a password reset, and whenever GitHub is linked to an existing account. Each says what happened, when (UTC), and links to `/forgot-password` in case it was not them. A failed email never blocks or undoes the action.
- **AC-17**: Each event in the **Security events** table writes one structured log line. No line contains an email address, name, token, password or IP address.
- **AC-18**: `POST /api/auth/register`, `/api/auth/forgot-password` and `/api/auth/reset-password` no longer exist, and the forms still work.
- **AC-19**: Every fix has a test. The unit, e2e and `visual` suites pass, and `pnpm baseline:compare` reports no `fail` row.

## Options considered

### Option 1: Fix in place

Keep Auth.js, signed cookies and the MongoDB limiter. Fix each finding where it lives, and move repeated rules into one place.

**Pros**:

- Smallest change to a live system, with no migration and no new service.
- The per request user lookup already exists, so session rules cost no extra query.

**Cons**:

- Still no list of active sessions, so you cannot end just one device.
- The project keeps owning its password and token code.

### Option 2: Store sessions in the database

Replace signed cookies with a session record per sign in.

**Pros**:

- Any single session can be ended, and users could see their devices.

**Cons**:

- Auth.js does not support password sign in with database sessions without custom work, and every sign in here except GitHub uses that provider type.
- Signs everyone out, adds a collection and a write path, and fixes only F7 and F11.

### Option 3: Move to a hosted auth provider or another auth library

**Pros**:

- Limits, verification and token handling become someone else's job.

**Cons**:

- Moves every account and password hash, and rebuilds onboarding and anonymous drafts around a new system.
- Far more risk than the findings justify.

## Decision

**Chosen option**: Option 1: Fix in place.

Fix all 14 findings inside the current Auth.js setup, with one shared implementation for each repeated rule.

**Implementation skills**: `playwright-best-practices` (`.agents/skills/playwright-best-practices/`)

## Rationale

The findings are missed copies and missing checks, not limits of the design. The session check already reads the user on every request, so deleted users, a maximum age and revocation all fit there at no extra cost. Options 2 and 3 would replace working code to fix a few of the findings, and each brings a risky migration to a live app.

Smaller calls made here:

- **Limits live in the server actions, and the API copies go.** One entry point per flow means the limits cannot drift apart again. Sharing one function across both was the runner up, but nothing in the repo calls the routes except one test.
- **Claim the token first, then apply the change.** One `findOneAndUpdate` clears the token and returns the user. The cost is that a failure right after it means asking for a new link. The runner up, one large conditional update, is harder to read and test.
- **Deny during an outage, but keep the cookie.** Trusting the cookie would let revoked users in during an outage.
- **Refuse passwords over 72 bytes instead of changing the hash.** 72 bytes is already very strong, and Argon2 would add a native dependency.
- **A reset unlinks GitHub.** Otherwise "reset your password" would be false advice in the security email, because an attacker's link would survive.

## Feature design

**Data model sketch**: no schema change and no migration. Existing `User` fields cover every rule. Two constraints matter:

- `githubId` has a sparse unique index (unique only among records that have the field). Unlinking must remove the field (`$unset`), never set it to `null`, or the second unlinked user collides with the first.
- The session token gains an optional `unavailable?: true` marker in `src/types/next-auth.d.ts`.

The limiter gains one bucket: `auth-attempt-account`, 20 per 15 minutes, keyed `email:<address, trimmed and lowercased>`.

**Cleared fields**:

| Fields on `User`                                                      | Password reset                                                    | Takeover of an unverified account (AC-7) |
| --------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------- |
| `passwordHash`                                                        | replaced with the new one                                         | set to `null`                            |
| `emailVerificationTokenHash`, `emailVerificationTokenExpiresAt`       | `null`                                                            | `null`                                   |
| `passwordResetTokenHash`, `passwordResetTokenExpiresAt`               | `null`                                                            | `null`                                   |
| `loginLinkTokenHash`, `loginLinkTokenExpiresAt`                       | `null`                                                            | `null`                                   |
| `onboardingClaimTokenHash`, `onboardingClaimTokenExpiresAt`           | `null`                                                            | `null`                                   |
| `pendingGithubId`, `pendingGithubImage`, `pendingGithubLinkExpiresAt` | `null`                                                            | `null`                                   |
| `githubId`                                                            | removed with `$unset`                                             | set to the new GitHub id                 |
| `image`                                                               | `null` if a GitHub account was linked (GitHub is its only source) | the new GitHub picture                   |
| `sessionsValidFrom`                                                   | now                                                               | now                                      |
| `emailVerifiedAt`                                                     | now, if it was empty                                              | now                                      |

The takeover is one `findOneAndUpdate` filtered on `emailVerifiedAt: null`. If it matches nothing, the account was verified in the meantime, so treat it as a verified account (step 5 of GitHub sign in).

**Session check** (`jwt` callback, in this order):

1. Remove any `unavailable` marker left by an earlier request.
2. On a request with no `user` (not a sign in): return `null` if `authAt` is missing or older than 90 days. This needs no database.
3. Load the user: by `githubId` from `account.providerAccountId` for a GitHub sign in, by `user.id` for the other providers, by `token.sub` otherwise.
4. If the load fails on a normal request because MongoDB cannot be reached (a server selection or network error), log it and return the token with `unavailable: true`. Return `null` for a `token.sub` that is not a valid id. Let any other error throw, as today, so a bug never looks like an outage. During a sign in, let every error throw, so no session is issued.
5. If no user is found, return `null`.
6. On a sign in, set `authAt` to now. A password sign in uses the time just before it read the account instead, and is refused if the password changed while it was being checked, so a reset that lands during the check still ends it.
7. Apply the existing `sessionsValidFrom` check, then copy the user's fields onto the token.

The `session` callback sets `session.user = undefined` when the token is `unavailable`. Set the key explicitly and do not delete it: next-auth puts the raw token in `user` when the key is missing, which would look signed in to `src/proxy.ts`.

`src/lib/db.ts` must clear `cache.promise` when the connection fails, so the next request tries again. Set `serverSelectionTimeoutMS` to 5000 there. This applies to every query in the app, not only session checks: during an outage they fail after 5 seconds instead of 30.

**GitHub sign in** (`signIn` callback, in this order):

1. An account with this `githubId` exists: refresh the image and allow.
2. No verified email: return `/login?error=github_email_unverified`, or `/login?error=github_unavailable` if the email lookup failed.
3. No account with this email: create one, already verified (as today). On a duplicate key error (two first sign ins at once), run these steps once more from step 1.
4. The account is unverified: apply AC-7, send the linked email, allow.
5. The account is verified: store the pending link and redirect to `/link-account` (as today).

The verified email comes from a custom `userinfo.request` on the GitHub provider, which reads both `/user` and `/user/emails` and returns the `/user` profile with `email` replaced by the picked address, or `null` if there is none. Pick the public profile email if it is in the verified list, else the verified primary, else any verified one, so most people keep the address used today. If `/user/emails` fails or answers with an error, log it and return `email: null` with `emailLookupFailed: true`, which the `signIn` callback reads from `profile`. Linked users can still sign in, because step 1 does not need an email. If `/user` fails, the sign in fails as today, because there is no GitHub id.

**API surface**:

| Surface                                                        | Kind          | Key inputs                                       | Result                                               | Auth     | Limits and key errors                                                                                     |
| -------------------------------------------------------------- | ------------- | ------------------------------------------------ | ---------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------- |
| `registerAction`                                               | server action | name, email, password (8 characters to 72 bytes) | redirect `/login?registered=1`                       | public   | `signup` per IP; email taken                                                                              |
| `claimEmailAction`                                             | server action | name, email, redirect path                       | signed in                                            | public   | `signup` per IP (was per caller); email limits as today                                                   |
| `forgotPasswordAction`                                         | server action | email                                            | same message always                                  | public   | email limits                                                                                              |
| `resetPasswordAction`                                          | server action | token, password (8 characters to 72 bytes)       | redirect `/login?reset=1`                            | token    | `auth-attempt` per IP, refunded on success; invalid or expired link                                       |
| `verifyEmailAction` (new)                                      | server action | token                                            | success; the client then goes to `/login?verified=1` | token    | `auth-attempt` per IP, refunded on success; invalid or expired link                                       |
| `completeLoginLinkAction`                                      | server action | token                                            | signed in                                            | token    | `auth-attempt` per IP (was per caller), not refunded, as today                                            |
| `linkGithubAccountAction`                                      | server action | email, password                                  | linked and signed in                                 | password | `auth-attempt` per IP, then the pending link check, then `auth-attempt-account`; both refunded on success |
| `loginAction`, credentials provider                            | server action | email, password                                  | signed in                                            | password | `auth-attempt` per IP plus `auth-attempt-account`, both refunded on success                               |
| `/verify-email?token=` (new)                                   | page          | token                                            | confirm button                                       | public   | missing token message                                                                                     |
| `GET /api/auth/verify-email`                                   | route         | token                                            | redirect to `/verify-email`, changes nothing         | public   | none                                                                                                      |
| `POST /api/auth/register`, `forgot-password`, `reset-password` | route         |                                                  | deleted                                              |          | 404 or 405                                                                                                |

How a limit reaches the form: the credentials provider throws a `CredentialsSignin` subclass with `code = "rate_limited"`, and `loginAction` turns that code into the AC-4 message. Reserve the IP budget first, then the account budget, before any password work. An attempt refused by the account limit still costs its IP budget.

`/verify-email` copies the `/login-link` pattern: the button calls the action, the action returns instead of redirecting, and the client navigates. On this page and `/reset-password`, the server passes the token to the form as a prop, the form keeps it in state, and only then is the address bar cleaned, so a failed submit can be retried. `Referrer-Policy: no-referrer` is a header set in `next.config.ts`, next to the `/login-link` rule. The text on `/verify-email` tells people who did not create an account to close the page.

**Value sourcing**:

| Action           | Value produced or displayed    | Source                                                                          |
| ---------------- | ------------------------------ | ------------------------------------------------------------------------------- |
| Session check    | age of the session             | `token.authAt`, set at sign in by the `jwt` callback (step 6)                   |
| Session check    | whether the session is revoked | `User.sessionsValidFrom`                                                        |
| GitHub sign in   | verified email                 | GitHub `/user/emails`, entries with `verified: true`                            |
| GitHub sign in   | GitHub id                      | `account.providerAccountId`                                                     |
| Password attempt | account limit key              | the submitted email, trimmed and lowercased                                     |
| All limits       | IP address                     | `callerIp()` as it is today (section 8 owns its trust rules)                    |
| Limit message    | language                       | `locale` cookie, through `getTranslations`                                      |
| Limit message    | "15 minutes"                   | the window length shared by both `auth-attempt` buckets                         |
| Security emails  | recipient                      | `User.email`                                                                    |
| Security emails  | time of the event              | server clock, written like `12 December 2026, 14:05 UTC`                        |
| Security emails  | subject                        | "Your Jovra password was changed" and "GitHub was linked to your Jovra account" |
| Security emails  | recovery link                  | `env.APP_URL` plus `/forgot-password`                                           |
| Log lines        | user                           | `User._id`, left out when no account matched                                    |

**Security events** (one helper, `src/lib/auth/security-log.ts`, writing one JSON line with `type: "security"`, `event`, and `userId` when known):

| Event                       | Extra fields                                                                                                                  | When                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `sign_in`                   | `provider` (`credentials`, `login-link`, `onboarding-claim`, `github`)                                                        | a session is issued, in the `jwt` callback when `user` is present, which is only at sign in |
| `sign_in_failed`            | `provider`, `reason` (`wrong_password`, `unusable_account`, `invalid_token`, `github_email_unverified`, `github_unavailable`) | a sign in is refused for a reason other than a limit                                        |
| `rate_limited`              | `bucket`                                                                                                                      | an auth action is refused by a limit                                                        |
| `password_reset`            |                                                                                                                               | a reset completes                                                                           |
| `email_verified`            | `method` (`verification_link`, `login_link`, `password_reset`, `github`)                                                      | an existing account's address is first proved                                               |
| `github_linked`             | `method` (`password`, `magic_link`, `github_verified_email`)                                                                  | GitHub is added to an existing account                                                      |
| `session_ended`             | `reason` (`revoked`, `expired`, `user_missing`)                                                                               | the session check returns `null`                                                            |
| `session_check_unavailable` | `error` (error name only)                                                                                                     | the database fails during the check                                                         |

The rules about log content cover this helper. Auth.js and existing `console.error` lines stay as they are, except that code added here never passes them an email or token.

**Key invariants**:

- No session is issued or accepted without a user record that exists at that moment.
- No token is read and cleared in separate steps.
- Every password comparison spends both the IP and the account budget first.
- Auth flows key their limits on the IP address, never on the session, because a new account is free.
- An address counts as verified only through its own inbox or GitHub's verified flag. If the proof is not the account's own verification link or a password reset (which replaces the password), the old password is dropped.
- Adding GitHub to an existing account always sends the email and the log line.

**Security model**: everything here is public by nature, so the proof is the token, the password or GitHub. Being signed in gives no extra rights in these flows. The data is personal data, so logs carry the user id only.

**Edge cases**:

- The security email fails: log it and carry on. It is sent after the change is saved and before the action returns, like the existing emails.
- Another account already took the `githubId` while a link was pending (duplicate key error): return the "linking request has expired" error, not a crash.
- The user reloads the reset or verify page after the token left the address bar: show the missing token message. The emailed link still works.
- A refund lands after the window rolled over: it does nothing, as today.

**Accepted risks**:

| Risk                                                                                                                                                              | Why it is accepted                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Register and onboarding say when an email is taken                                                                                                                | Clear for real users; now limited to 50 per hour per IP address                                                          |
| Anyone can block password login on an account for 15 minutes with 20 wrong guesses                                                                                | Magic link and GitHub still work                                                                                         |
| A single device cannot be signed out on its own                                                                                                                   | Needs database sessions; a reset ends all sessions                                                                       |
| Content a stranger added to an unverified account stays when the real owner takes it over                                                                         | Their access ends; the owner can delete the content                                                                      |
| Signing out clears the cookie but does not cancel a stolen copy                                                                                                   | The 90 day cap and a reset bound it                                                                                      |
| A person whose GitHub email differs from their Jovra email gets a new account if they sign in with GitHub after a reset unlinked it                               | Rare; they can still use password or magic link                                                                          |
| An owner could confirm a signup a stranger made with their email, which makes the stranger's password work                                                        | The confirm page says to close it if they did not sign up; asking for the password was considered and declined           |
| Auth.js's own endpoints for magic link and onboarding tokens skip the per IP limit                                                                                | The tokens are 256 bit random values that work once, so guessing is not possible                                         |
| Timing on the link account form can show that an email has a pending link                                                                                         | The `/link-account` page already shows the same thing, for at most 10 minutes                                            |
| An old password sign in can survive a reset if saving the reset stalls for about as long as a password check (250 ms), or two servers' clocks differ by that much | Never reproduced, in 60 timed rounds and a nonstop sign in loop; closing it fully needs the database's own clock         |
| A magic link or onboarding sign in finishing within the same few milliseconds as a reset can survive it                                                           | It takes a live single use token; for a magic link that means access to the inbox, which could reset the password anyway |

**Critical test scenarios**:

- Happy path: register, open the verify page, confirm, sign in with the password (e2e), verifies **AC-8**, **AC-18**
- Opening a verification link without pressing the button leaves the account unverified (e2e), verifies **AC-8**
- The 21st wrong password is refused with the limit message, and so is the right password after it; a magic link still works (e2e, with its own seeded user), verifies **AC-3**, **AC-4**
- Link account with no pending link gives the same error for a right and a wrong password, never compares a password, and leaves the account limit untouched, verifies **AC-1**
- Each action in AC-2 is refused at its limit and keyed on the IP address with a session present, verifies **AC-2**
- The GitHub paths: linked id with a changed email, no verified email, new user, unverified match, verified match, failed email lookup, two first sign ins at once, verifies **AC-5**, **AC-6**, **AC-7**
- The token filter and the clearing are one `findOneAndUpdate` (unit), and a second use of one link fails (e2e), verifies **AC-9**
- Session check: missing user, 89 and 91 days old, no `authAt`, connection error then recovery, an unrelated error that is not treated as an outage, verifies **AC-10**, **AC-11**, **AC-12**
- An `unavailable` token gives `auth()` no `user` at all, and a rejected first connection is retried, verifies **AC-12**
- A reset clears everything and removes the `githubId` field; two unlinked users can exist at once, verifies **AC-13**
- A 73 byte password is refused, including one under 72 characters with accented letters, verifies **AC-14**
- Forgot password responds before the lookup runs; `/verify-email` and `/reset-password` send `no-referrer`, verifies **AC-15**
- A failing email does not undo a reset or a link, and no log line contains the email or token, verifies **AC-16**, **AC-17**

## Build plan

Five slices, each a thin end to end change with its own tests and its own pull request, highest risk first (the project's Tracer Bullet approach). Each can ship alone.

1. **Limits.** Delete the three API routes, move `e2e/rate-limit.spec.ts` to the forgot password form, and fix comments that name the old routes. Add the `auth-attempt-account` bucket and `refundRateLimitForIp`. Apply the limits to every existing action in the API surface table, keyed on IP (`verifyEmailAction` arrives in slice 4). Check for a pending link before any password in `linkGithubAccount`. Return the translated limit message. Add the security log helper with `rate_limited` and the credentials events. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-17**, **AC-18**
2. **GitHub identity.** Add the verified email lookup, the new `signIn` order, the `githubId` lookup in the `jwt` callback (only step 3 of the session check; slice 3 does the rest), the takeover of unverified accounts, the login page message, the linked email and its log events. Satisfies **AC-5**, **AC-6**, **AC-7**, **AC-16**, **AC-17**
3. **Sessions.** Reorder the `jwt` callback for missing users, the 90 day cap and the database failure path. Update the `session` callback and fix the connection retry and timeout in `src/lib/db.ts`. Satisfies **AC-10**, **AC-11**, **AC-12**, **AC-17**
4. **Tokens and reset.** Claim tokens in one step. Add `/verify-email` and `verifyEmailAction` with its limit, and turn the old route into a redirect. Make a reset clear everything and send its email. Add the 72 byte rule. Move the forgot password work into `after()`. Strip tokens from the address bar and set `no-referrer` on both pages. Satisfies **AC-2**, **AC-8**, **AC-9**, **AC-13**, **AC-14**, **AC-15**, **AC-16**, **AC-17**
5. **Close out.** Run `pnpm knip`, the full suites and `pnpm baseline:compare` on the merged result, and fix what they find. Satisfies **AC-19**

Page text, the login messages and the limit message go into all four catalogs in `messages/`. The 72 byte message stays in the Zod schema next to the other password messages, which are English only today.

## Consequences

**Positive**:

- All three hardening items assigned to this section close, plus eleven new findings.
- A password reset becomes a full recovery: one action shuts everyone else out.
- It becomes safe to add account deletion later, because a deleted user's session ends at once.

**Negative / tradeoffs**:

- Verifying an email takes one more click.
- Every database query in the app gives up on an unreachable server after 5 seconds, not 30, so a slow failover shows errors sooner.
- A password reset removes the GitHub profile picture until GitHub is linked again.
- Everyone signs in again at least every 90 days, and sessions from before the November 2026 revocation change end once when slice 3 ships.
- People who use GitHub and reset their password must enter the new password once to link GitHub again.
- Two more kinds of email count against the Resend quota.
- GitHub sign in makes one more API call for people with a public email.
- Anything outside this repo that calls the three deleted routes will break.

**Neutral**:

- The session check still runs a database query on every page request. Section 9 (server performance) owns that cost.
- During a database outage, protected pages send people to the login page until it recovers. The proxy and the page each check the session, so one page load can wait about 10 seconds.

## Follow-up

- [ ] Check in the Resend dashboard that click tracking is off, since it would route sign in and reset links through Resend's servers
- [ ] Account deletion, sign out everywhere, and changing the password while signed in are listed under Deferred in the scope
- [ ] Section 8 owns whether `x-forwarded-for` can be trusted (H-8), which every IP limit here depends on
- [ ] Section 8 could require a minimum length for `AUTH_SECRET`, which today accepts a single character. Check the live value's length before raising it
- [ ] Section 9: the comment in `src/proxy.ts` says there is no database query, but there is one per page request
- [ ] Section 9: unverified accounts that nobody completes are never cleaned up
- [ ] Section 13: security emails and validation messages are English only
