# 0011 · Verify: translated error keys (slice 5a)

Every `error` an action in `src/app/actions/resume.ts` or `src/app/actions/auth.ts` returns, with the catalog key it now comes from. The English text is word for word what the action returned before (AC-9). Keys that already existed with the same English are reused, from the namespace that holds them.

## Resume actions (`Builder`)

| Key                              | English text                                             |
| -------------------------------- | -------------------------------------------------------- |
| `Builder.resumeNotFound`         | That resume could no longer be found.                    |
| `Uploads.tooManyRequests`        | Too many requests. Try again in a little while. (reused) |
| `Builder.formInvalid`            | Check the form for errors.                               |
| `Builder.skillDuplicateName`     | You already have a skill with that name.                 |
| `Builder.sectionOrderInvalid`    | Check the section order.                                 |
| `Builder.resumeNameInvalid`      | Invalid name.                                            |
| `Builder.accentColorInvalid`     | Use a hex color like #2563eb.                            |
| `Builder.textSettingsInvalid`    | Check the text settings.                                 |
| `Builder.layoutSettingsInvalid`  | Check the layout settings.                               |
| `Builder.templateInvalid`        | Invalid template.                                        |
| `Builder.coverLetterInvalid`     | Check the cover letter for errors.                       |
| `Builder.sharingUpdateFailed`    | Couldn't update sharing.                                 |
| `Builder.shareLinkRotateFailed`  | Couldn't create a new link.                              |
| `Builder.entryRestoreFailed`     | That item can no longer be restored.                     |
| `Builder.resumeCreateFailed`     | Couldn't create a new resume.                            |
| `Builder.onboardingCreateFailed` | Couldn't create your resume.                             |
| `Builder.resumeDuplicateFailed`  | Couldn't duplicate that resume.                          |
| `Builder.resumeRenameFailed`     | Couldn't rename that resume.                             |
| `Builder.resumeDeleteFailed`     | Couldn't delete that resume.                             |
| `Builder.resumeRestoreFailed`    | Couldn't restore that resume.                            |

`Builder.sectionCapError` and `Builder.htmlTooLongError` were already translated. A name that fails `resumeNameSchema` still returns the Zod issue message, which stays English until section 12 translates the Zod form messages (open item in `index.md`); `Builder.resumeNameInvalid` covers only the fallback.

## Auth actions (`Auth`)

| Key                            | English text                                                                                                    | Source                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `Uploads.tooManyRequests`      | Too many requests. Try again in a little while. (reused)                                                        | every IP and email limit                      |
| `Uploads.invalidEmail`         | Enter a valid email. (reused)                                                                                   | forgot password, login link request           |
| `Auth.invalidTokenError`       | That verification link is invalid or expired. (already used)                                                    | verify email                                  |
| `Auth.credentialsInputInvalid` | Enter a valid email and password.                                                                               | login, bad payload                            |
| `Auth.signInFailed`            | Invalid email or password, or account not yet verified.                                                         | login, `AuthError`                            |
| `Auth.formInvalid`             | Check the form for errors.                                                                                      | register, reset password                      |
| `Auth.emailTaken`              | An account with this email already exists.                                                                      | register, service code `email_taken`          |
| `Auth.emailDeliveryFailed`     | We couldn't send the verification email. Please try again in a moment.                                          | register, code `email_delivery_failed`        |
| `Auth.invalidResetLink`        | Invalid or expired reset link.                                                                                  | reset password, new code `invalid_reset_link` |
| `Auth.nameEmailInvalid`        | Enter a valid name and email.                                                                                   | claim email, bad payload                      |
| `Auth.emailAlreadyRegistered`  | A user with the email address provided already exists! Go check your email! It has a magic link to sign you in. | claim email, existing account                 |
| `Auth.signInRetry`             | Something went wrong signing you in. Try again.                                                                 | claim email, `AuthError`                      |
| `Auth.loginLinkMissingCode`    | That link is missing its sign-in code.                                                                          | complete login link, empty token              |
| `Auth.loginLinkInvalid`        | That link is invalid or has expired.                                                                            | complete login link                           |
| `Auth.passwordRequired`        | Enter your password.                                                                                            | link GitHub, bad payload                      |
| `Auth.linkRequestExpired`      | That linking request has expired. Try signing in with GitHub again.                                             | link GitHub, code `no_pending_link`           |
| `Auth.wrongPassword`           | Incorrect password.                                                                                             | link GitHub, code `wrong_password`            |
| `Auth.linkedSignInFailed`      | Linked, but sign-in failed — try signing in below.                                                              | link GitHub, `AuthError`                      |
| `Auth.nameInvalid`             | Enter a valid name.                                                                                             | update name, bad payload                      |
| `Auth.signInRequired`          | Sign in required.                                                                                               | update name, no session                       |

The service codes `invalid_claim` (`consumeOnboardingClaimToken`) and `invalid_login_link` (`verifyLoginLinkToken`) are added too; only `src/auth.ts` reads those results, and it keeps reading `error`, so no action maps them.

Success `message` results ("Signed in.", "Check your email for the link.", the reset link notice) are not errors and are out of AC-9's scope.
