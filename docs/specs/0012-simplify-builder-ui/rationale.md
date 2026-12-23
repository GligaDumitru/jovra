# 0012. Rationale

## Context

The builder is the product's core screen and its largest client code: `template-styles.ts` (907 lines), `resume-preview.tsx` (726), `builder-shell.tsx` (694) and seven section forms (about 1,700 lines together). Spec 0010 made it fast; this section makes it easier to change. Each form repeats the same list wiring (field array, watch, autosave, undo remove, push values up) and the same undo card. The shell has four near identical section branches. The preview mixes date helpers into a component file and builds the two layouts from the same five blocks written twice. The template file repeats about eight base rules in each of 16 blocks, and its two cover letter blocks are near copies.

Five gaps sit in the same code. The builder renders on the server, but `register` fills inputs only after startup, so the server HTML shows empty inputs: typing before startup is replaced by the saved value, and a click on a button such as "Add link" does nothing (found 2026-12-15, seen again in the spec 0010 verify). Zod form messages are English in every locale (spec 0011 follow up). On phones, "My resumes" overlaps the Edit tab, and the section nav appears only after startup because it waits on a JavaScript media query (layout shift 0.08). On the dashboard every card renders a live preview with its fit work, all at once (deferred F4).

The forces: no change to what the resume looks like (preview, print page and PDF), no change to the save path, the memo work from spec 0010 must keep its stable props, and every user facing string goes through the catalogs. The proof has to come from suites that already exist.

## Options considered

### Option 1: Simplify in place, slice by slice (chosen)

Extract the repeated wiring into a hook and a component, drive the shell from a table, move helpers out of the preview, trim the template file lightly, and fix the five gaps with native tools.

**Pros**: each PR is small and proven by the existing suites; no new state model; the template cascade stays untouched.
**Cons**: about 8 PRs; the 16 template blocks keep their repetition.

### Option 2: Deeper restructure

One `useReducer` for all builder state, a shared base plus overrides for the template CSS, and a generic entry card for every form.

**Pros**: the most lines saved (several hundred more).
**Cons**: every memo'd prop must be rechecked against spec 0010; moving CSS rules can change which rule wins in ways screenshots may miss; the employment card's AI rewrite needs slots in a generic card.

### Option 3: Leave the code, fix the gaps only

Ship the five fixes and skip the refactor.

**Pros**: the smallest change.
**Cons**: the forms, shell and preview stay as hard to change as today, which is the reason this section exists.

## Rationale

Option 1 takes most of the size out at the lowest risk. The repeated form wiring and the four shell branches are where changes hurt today, and both extract cleanly without touching how state flows, so the spec 0010 render tests stay a valid guard. The template file is the riskiest to touch for the least gain: a shared base changes the cascade, so the owner chose the light touch, and a byte equality test makes even that change provable.

The startup fix uses a disabled `<fieldset>`: the browser itself locks every native input and button inside it, with no per control flag, and `defaultValue` puts the saved values in the server HTML so the user sees them at once. The cost is a short dimmed moment on slow loads, which the owner accepted. Showing values read only without dimming was the runner up; it needs a flag on every control and still drops clicks silently.

For the messages, keys in the schema keep one schema for browser and server and fit the project's existing prop drilled labels. A schema factory per request would double how schemas are built for models and AI code that never show these messages, and a Zod global error map is module level state, which the build's double module load makes unreliable (AGENTS.md).

For the cards, paging was already off, so the remaining cost is the fit work and the render itself; lazy mounting removes both for cards off screen. A static image thumbnail would be cheaper still, but it needs a server render pipeline and blob storage, which is a feature, not a quality fix.

### Amendment: two row phone header (2026-12-23, slice 7)

The first AC-8 assumed the icon link alone would clear the Edit tab. Measured on a production build at 320 px, the tab group by itself (Edit, Preview, Customize, More) needs 268 px in en, 312 px in fr, 316 px in es and 367 px in ro, against 272 px of room. So the tabs overflowed in three locales with no link at all. Options weighed: two rows below `sm` (chosen by the owner), one compact row with shorter es, fr and ro labels (a copy change that still might not fit), or narrowing the AC to en only (leaves a known overflow). Two rows fit every locale without touching copy, and change nothing from `sm` up. The layout shift test also gained the chunk hold, because without it the old code passed.

## Evidence: file map (2026-12-23)

- `template-styles.ts`: shared blocks at lines 22 to 99, `TEMPLATE_CSS` at 120 to 847 (16 blocks), cache and scoping at 848 to 882, `COVER_LETTER_CSS` at 884 to 903. Imported only by `resume-preview.tsx` and `cover-letter-preview.tsx`.
- `resume-preview.tsx`: helpers at 29 to 92, `TWO_COLUMN_LAYOUT` at 93, section components at 147 to 380, main component at 380 to 668, the two sheet branches at 669 to 707.
- `builder-shell.tsx`: 14 `useState` at 135 to 148, collapse state at 227 to 248, drag and move at 309 to 340, four alike section branches at about 451 to 555.
- Forms: list wiring repeated in employment (87 to 137), education (80 to 127), links (41 to 55), skills (48 to 61), languages (51 to 63), custom (69 to 115); undo card repeated six times. Existing shared pieces: `use-undoable-remove.ts`, `use-autosave.ts`, `sortable-block.tsx`, `collapsible-section.tsx`.
- Startup: `BuilderShell` is a client component rendered on the server; only the rich text editor is `ssr: false`. No ready flag exists. The e2e suite works around lost clicks with `networkidle` (`e2e/builder.spec.ts:102`, `:715`).
- Messages: `textMax` (line 102), `endAfterStartError` (252), the email message (134), `resumeNameSchema` (504); the rename action returns `issues[0].message` (`src/app/actions/resume.ts:383`).
- Mobile: `MobileSectionNav` returns null until `useIsMobile()` (matchMedia, server snapshot `false`) is true; "My resumes" is a text link at `builder-header-bar.tsx:67`.
- Cards: `ResumeThumbnail` in `dashboard-shell.tsx` renders `ResumePreview` without `paginated`, so `usePagedPreview` returns early; all resumes are listed with no pagination.

### Cross check (Sonnet, 2026-12-23)

An independent read found ten gaps; the owner took the recommended fix for each: numbers carried in the message string (`textMax:120`) read by one `fieldError` helper; the lock as a `ReadyFieldset` that wraps the header too and holds the hook itself, so the memoised forms do not re-render; `defaultValue` only on `register` inputs; a permanent lock when JavaScript fails, accepted; a new layout shift e2e on a production build; a global `IntersectionObserver` stub; `rootMargin: "100% 0px"`. `inert` was weighed against the fieldset: it also blocks non native controls, but loses native `disabled` semantics for assistive tech, and every control in the builder is a native input or button, so the fieldset stays. The mobile nav moves to `lg:hidden` against its recorded comment; the desktop locators that broke before get scoped to the form.
