# Verify: Security, uploads, import, photo · spec 0005 · updated 2026-12-15

_Steps derived from spec 0005 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [ ] Dashboard, Import resume: the dialog shows "Files up to 4 MB." → AC-1, AC-13
- [ ] Dashboard, Import resume, pick a PDF just over 4,000,000 bytes, Import: "That file is too large. Try one under 4 MB." shows, and the network panel shows no action request → AC-1
- [ ] Homepage, signed out, Upload my CV, same oversized PDF: same message, no request → AC-1
- [ ] Builder, Personal details, upload a photo, crop, save: the photo appears (a crop always comes out under 4 MB) → AC-1, AC-9
- [ ] Switch the language to Español (then Français, Română): repeat the oversized import; the message and the size hint are in that language, with "4" written the local way → AC-13
- [ ] Dashboard, import a text file renamed `resume.pdf`: "That file isn't a PDF or DOCX." and no new resume → AC-2
- [ ] Dashboard, import a real 2 to 4 MB PDF and a real DOCX (needs AI, so on localhost or the preview): both open in the builder with their content → AC-1, AC-2, AC-3, AC-4
- [ ] Dashboard, import a DOCX whose zip holds a 60 MB file of zeros (a "zip bomb"): "That file is too complex to read…" quickly, and the server log has `upload_rejected` with `reason: "zip_size"` → AC-3, AC-14
- [ ] Dashboard, import a DOCX with no text (an empty Word document): "We couldn't find any text in that file." and no AI call → AC-4
- [ ] Homepage, signed out, Upload my CV with a text file renamed `.pdf` and a brand new email: the wrong type message shows, and no user with that email exists afterwards → AC-5
- [ ] Homepage, signed out, Upload my CV with a bad file and an email that already has an account: the file error shows, not the "already exists" message, and no email is sent → AC-5
- [ ] Import a PDF whose text contains a link like `javascript:alert(1)` and one like `example.com`: in the builder, the first is gone and the second reads `https://example.com`; the server log has `import_clamped` with `links.N.url` paths only → AC-6, AC-7, AC-14
- [ ] Open the share page of a resume seeded with a `javascript:` link: no such `href` on the page → AC-6
- [ ] Builder, paste over 20,000 characters into Summary: the save is refused with the "too long" message → AC-8
- [ ] Builder, upload a photo, duplicate the resume on the dashboard, remove the photo from the copy: the original still shows its photo, and its blob is still there → AC-10
- [ ] Remove the photo from the original too: its blob is deleted from the store → AC-10

## Commands

- [ ] `pnpm db:resume-indexes` → lists `create photo_pathname_1` as a change; after `--apply`, the live index list shows `photo_pathname_1 {"personalDetails.photo.pathname":1} (sparse)` → AC-10
- [ ] `pnpm db:stored-html` → reports any `links.N.url` that would change and any `personalDetails.summary` over 20,000 (report only); after `--apply`, a second dry run lists no links → AC-6, AC-8
- [ ] `pnpm blob:orphans` against production → counts only; "Referenced by a row" is close to "Rows holding a photo" → AC-11
- [ ] `SWEEP_EXPECTED_DB=other pnpm blob:orphans` → refuses with exit code 1, nothing done → AC-11
- [ ] GitHub, Actions, Photo orphan sweep, Run workflow, with the two secrets missing → the `sweep` job is skipped → AC-12
- [ ] Same workflow with both secrets set → the log shows counts only, no pathnames or URLs → AC-12
- [ ] `pnpm test` → the zip reader, link rule, clamp, orphan planner and photo ownership tests pass → AC-15
- [ ] `pnpm test:e2e` (use `--workers=1` if the dashboard duplicate spec is flaky) → the size, wrong type and share page link specs pass → AC-15
- [ ] Search the upload, import and photo code for outbound requests → only Vercel Blob, the AI Gateway and MongoDB → AC-16

## Value sourcing checks

- [ ] The cap is one constant: change nothing, but confirm a 4,000,000 byte file is accepted and 4,000,001 refused, in the dialog and on the server → `UPLOAD_MAX_BYTES`
- [ ] The real file kind comes from the bytes: a real PDF declared as DOCX is refused → declared type confirmed by bytes
- [ ] The DOCX budget is measured, not read from headers: a zip that lies small about its size is still refused → `inspectDocx`
- [ ] The text length comes from mammoth: 50,000 characters pass, 50,001 are refused → `IMPORT_TEXT_MAX`
- [ ] The clamp's caps match a manual save: an imported company name over 160 characters is cut to exactly 160 → `FIELD_MAX`
- [ ] The imported email is kept only when valid and at most 254 characters → `z.email()`
- [ ] `import_clamped` carries the id of the resume just created, matching the builder URL → `resumeId`
- [ ] `{max}` reads "4" in every locale → `formatUploadMax`
- [ ] The sweep refuses any database but `SWEEP_EXPECTED_DB` (default `jovra_preprod`) → `db.databaseName`
- [ ] The link rule is the same on import, read and scan: `example.com:8080/x` becomes `https://…`, `tel:123` is dropped, everywhere → `safeLinkUrl`
- [ ] Error text follows the `locale` cookie → `Uploads.*`
- [ ] A photo blob stays while any row, including an archived or anon one, holds its pathname → `ResumeModel.exists`
- [ ] The sweep lists `resume-photos/` with paging, then reads references; a blob under 24 hours old is never an orphan → `list()`, `uploadedAt`

## Acceptance-criteria coverage

- AC-1, AC-13 · size and language steps · AC-2 to AC-5 · byte, zip, text and homepage order steps · AC-6 to AC-8 · link, clamp and summary steps · AC-9, AC-10 · photo steps · AC-11, AC-12 · sweep commands · AC-14 · log lines in the import steps · AC-15 · test commands · AC-16 · outbound request search
