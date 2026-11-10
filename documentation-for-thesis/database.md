# Database

> Status key: **[Verified]** / **[Partial]** / **[Unverified]** — see `overview.md`. No real database records were accessed to produce this document — all information comes from the Mongoose schema definitions in source code.

## 1. Engine and Connection

MongoDB, accessed through Mongoose (`src/lib/db.ts`). The connection string is read from the `MONGODB_URI` environment variable (name only — no value reproduced here) and validated at startup via a Zod schema (`src/lib/env.ts`). [Verified]

Connection caching: a module-level cache object is stored on the Node global object so that repeated invocations (hot-reload in development, concurrent serverless function warm starts in production) reuse a single in-flight connection promise rather than opening duplicate connections — the standard pattern for Mongoose in a serverless/Next.js environment. No explicit connection-pool size was found configured in code; if tuned, it would be set elsewhere (e.g., in the connection string itself, which was not inspected). [Partial — pool sizing unconfirmed]

## 2. Models

Three Mongoose models exist, defined in `src/models/`.

### `User` (`src/models/User.ts`)

| Field                                                                        | Type        | Notes                                                    |
| ---------------------------------------------------------------------------- | ----------- | -------------------------------------------------------- |
| `email`                                                                      | String      | required, unique, lowercased                             |
| `passwordHash`                                                               | String      | nullable — OAuth-only users have no password             |
| `name`                                                                       | String      | required                                                 |
| `image`                                                                      | String      | nullable                                                 |
| `githubId`                                                                   | String      | unique, sparse (allows many `null`s without collision)   |
| `emailVerifiedAt`                                                            | Date        | nullable                                                 |
| `emailVerificationTokenHash`, `passwordResetTokenHash`, `loginLinkTokenHash` | String      | nullable — SHA-256 hashes, never raw tokens              |
| corresponding `*ExpiresAt` fields                                            | Date        | nullable                                                 |
| `loginLinkLastSentAt`                                                        | Date        | nullable — resend-cooldown tracking                      |
| `pendingGithubId`, `pendingGithubImage`, `pendingGithubLinkExpiresAt`        | String/Date | nullable — transient state during GitHub account-linking |

Timestamps (`createdAt`/`updatedAt`) enabled. [Verified]

### `Resume` (`src/models/Resume.ts`)

The central document. Key top-level fields:

| Field                                   | Type                | Notes                                                                                                   |
| --------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------- |
| `userId`                                | ObjectId ref `User` | nullable, indexed — null for anonymous drafts                                                           |
| `anonId`                                | String              | nullable, indexed — identifies an anonymous draft; mutually exclusive with `userId`                     |
| `name`                                  | String              | default `"Resume"`                                                                                      |
| `templateId`                            | String enum         | default `"minimal"` — **see caveat below**                                                              |
| `accentColor`                           | String              | nullable                                                                                                |
| `skillsShowLevel`, `languagesShowLevel` | Boolean             | default `true`                                                                                          |
| `shareId`                               | String              | unique, sparse — public share identifier, no default (deliberately, to avoid a null-collision incident) |
| `sharingEnabled`                        | Boolean             | default `false`                                                                                         |
| `archivedAt`                            | Date                | nullable, indexed — soft-delete marker                                                                  |
| `lastExportedAt`                        | Date                | nullable                                                                                                |

Resume content is embedded as **typed Mongoose sub-schemas** (not a loosely-typed `Mixed` blob): `personalDetails`, `textSettings`, `layoutSettings`, `links[]`, `employment[]`, `education[]`, `skills[]`, `languages[]`, `customSections[]` (each with nested `items[]`), `sectionOrder[]` (string array), and `coverLetter`. Each sub-schema declares its own field types, `required`/`default`/`enum` constraints. [Verified]

**Template ID enum discrepancy** [Partial]: the Mongoose `templateId` enum lists only 5 values (`minimal, modern, classic, essential, professional`), while the application's actual template catalog (`src/lib/validations/resume.ts`) defines 16. This is not currently a functional bug — the save path that writes `templateId` does not run Mongoose validators by default — but it means the persistence-layer schema is stale relative to the application layer and should not be treated as the authoritative list of supported templates.

### `DeletedResumeEntry` (`src/models/DeletedResumeEntry.ts`)

A tombstone collection supporting per-field undo-delete, independent of whole-resume archival:

| Field              | Type                  | Notes                                                                                                                                                         |
| ------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId`, `anonId` | ObjectId/String       | nullable, indexed                                                                                                                                             |
| `resumeId`         | ObjectId ref `Resume` | indexed                                                                                                                                                       |
| `section`          | String enum           | `employment \| education \| skills \| languages \| links \| custom`                                                                                           |
| `customSectionId`  | String                | nullable — which custom section to restore into                                                                                                               |
| `data`             | Mixed                 | the deleted sub-document itself — the only untyped field in the entire database layer, intentionally, since it can hold any one of six different entry shapes |
| `deletedAt`        | Date                  | default `Date.now`                                                                                                                                            |

[Verified]

## 3. Relationships

- **User → Resume**: one-to-many, by reference (`Resume.userId`). Not enforced at the database level (Mongoose does not implement foreign-key constraints); `.populate()` is not used — resume reads filter directly by `userId`. [Verified]
- **Anonymous drafts**: a `Resume` can instead be keyed by `anonId` (cookie-based identity) with `userId` left `null`. On sign-in, `claimAnonDraftIfPresent()` performs a one-time reassignment of the draft's `userId`, clearing `anonId`. [Verified]
- **User/Resume → DeletedResumeEntry**: one-to-many, by reference, resolved manually (no `.populate()`), scoped the same way as Resume (`userId`/`anonId` + `resumeId`). [Verified]
- All other resume content (personal details, work history, skills, etc.) is **embedded**, not referenced — it lives as nested sub-documents inside a single `Resume` document, including the cover letter, which is explicitly modeled as part of the same document rather than a separate entity. [Verified]
- No many-to-many relationships exist in this schema.

## 4. Indexes and Constraints

| Field                            | Model              | Type                          |
| -------------------------------- | ------------------ | ----------------------------- |
| `email`                          | User               | unique                        |
| `githubId`                       | User               | unique, sparse                |
| `shareId`                        | Resume             | unique, sparse                |
| `userId`, `anonId`, `archivedAt` | Resume             | single-field index            |
| `userId`, `anonId`, `resumeId`   | DeletedResumeEntry | single-field index            |
| `archivedAt`                     | Resume             | **TTL index**, 30-day expiry  |
| `deletedAt`                      | DeletedResumeEntry | **TTL index**, 24-hour expiry |

No compound indexes exist. MongoDB TTL indexes only expire documents with a real `Date` value in the indexed field — documents with `null` are permanently exempt, which is how active (non-archived) resumes and non-tombstone state are protected from the same index. [Verified]

## 5. Soft-Delete and Trash Mechanisms

Two independent mechanisms operate at different granularities:

1. **Whole-resume archive** (30-day retention): setting `archivedAt` removes a resume from all active-resume queries; clearing it restores the resume. After 30 days, MongoDB's TTL index physically and permanently deletes the document — this is a true purge, not just an application-level filter. [Verified]
2. **Per-entry trash** (24-hour retention): deleting a single array entry (e.g., one employment item) writes a `DeletedResumeEntry` tombstone holding a copy of that entry. Restoring it re-inserts the copy into the live resume and deletes the tombstone. If 24 hours pass unrestored, the TTL index deletes the tombstone — the original resume is unaffected either way, since the entry was already removed from it at delete time. [Verified]

## 6. Validation Layering

Database-level constraints (Mongoose `required`/`enum`) are deliberately looser in practice than the application's real validation, which happens in an independent Zod schema layer (`src/lib/validations/resume.ts`) used for form input and Server Action argument validation. The two layers are structurally similar but not code-shared, and the `templateId` enum discrepancy described above is the clearest confirmed example of drift between them. [Partial — flagged as a design characteristic worth discussing, not necessarily a defect]
