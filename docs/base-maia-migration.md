# Migrating to base-maia (preset `bbWSM4m`)

Goal: the app should feel like <https://ui.shadcn.com/create?preset=bbWSM4m> —
components, spacing and type coming from the theme, so a future preset swap
repaints the product instead of leaving a hand-styled layer behind.

Every number below is measured from the tree, not estimated. Re-run the
commands in **Appendix** to refresh them.

---

## TL;DR

The scary part is already done. The colour layer migrated cleanly when the
preset was applied: **all 32 shadcn tokens in `:root` are byte-identical to
the preset's canonical values.** There is no palette to port.

What remains is a parallel design system — the brand layer from the earlier
restyle Epics — still living in app markup alongside base-maia:

| Area                                                      | Sites   | Nature                                    |
| --------------------------------------------------------- | ------- | ----------------------------------------- |
| `t-body` / `t-caption`                                    | **158** | Mechanical. Exact 1:1, zero visual change |
| `t-h1` / `t-h2` / `t-display` / `t-label` / `t-editorial` | **39**  | Needs a design decision                   |
| `elev-1` / `elev-2` / `elev-paper`                        | 14      | Mostly mechanical                         |
| raw `<button>` outside `ui/`                              | 38      | Replace with `Button`                     |
| arbitrary `h-[…]` / `w-[…]`                               | 17      | Snap to theme steps                       |
| `--rhythm-*`                                              | 3       | Delete, use Tailwind gaps                 |
| dead tokens in `globals.css`                              | 9       | Delete outright                           |

Spread over **59 files** carrying `t-*`, with a long tail — the heaviest file
has 12 sites.

---

## 1. What is already correct — do not touch

Verified by scaffolding the preset into a scratch project and diffing `:root`
token by token:

```
identical:  32 / 32
different:  none
missing:    none
```

`--background`, `--foreground`, `--card`, `--popover`, `--primary`
(`oklch(0.555 0.163 48.998)`), `--secondary`, `--muted`, `--accent`,
`--destructive`, `--border`, `--input`, `--ring`, `--chart-1..5`,
`--sidebar-*`, `--radius` (`0.625rem`) — all already the preset's values.

`docs/design-system.md` still describes this palette as "Clay `#b0552e`". That
document is **stale**: the preset overwrote the palette, and clay and the
preset's amber are near-identical hues, which is why nobody noticed. Fixing
that doc is Phase 5.

All 16 components in `src/components/ui/` are stock base-maia. `select.tsx`
was re-installed with `--overwrite` and diffed against its backup under
identical Prettier config: byte-identical.

---

## 2. What stays, deliberately

These are **product concepts, not theme values**. They must survive the
migration, and `project-ui-rules` should say so explicitly.

| Token             | Why it stays                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--document`      | The résumé/cover-letter page itself. Always paper white, in both themes. It is the artifact the product _produces_, not the product's chrome. `.dark` re-pins it to the same value on purpose. |
| `--canvas`        | The surface a document sits on (builder preview, share page). 13 uses: `bg-canvas` ×5, `rounded-canvas` ×8.                                                                                    |
| `--radius-canvas` | The preview panel's own radius, deliberately outside the `xs…4xl` ladder.                                                                                                                      |
| `--success`       | 1 use (`bg-success` on the account avatar's online badge). The preset has no success colour. Keep, or fold into a `Badge` variant.                                                             |

`src/lib/pdf/template-styles.ts` already uses a **literal white**, not
`var(--document)`, with a comment explaining why. The PDF renderer is
unaffected by any of this work.

---

## 3. Phases

Each phase is independently shippable and independently revertable.

### Phase 1 — Delete dead tokens · ~30 min · zero visual change

Nine tokens in `globals.css` have **zero consumers** anywhere in `src/` or
`e2e/`:

| Token                                                                              | Consumers | Note                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--clay`, `--clay-press`, `--clay-lift`, `--clay-hi`, `--clay-wash`, `--clay-deep` | 0         | Exist only to feed `--primary-hover`                                                                                                                                                                             |
| `--primary-hover`                                                                  | 0         | Base-maia's button uses `hover:bg-primary/80`                                                                                                                                                                    |
| `--destructive-foreground`                                                         | 0         | Not a preset token                                                                                                                                                                                               |
| `--info`                                                                           | 0         | No `bg-info` / `text-info` / `border-info` anywhere                                                                                                                                                              |
| `--document-rule`                                                                  | 0         | No `border-document-rule` anywhere                                                                                                                                                                               |
| `--radius-xs`                                                                      | 0         | `rounded-xs` unused                                                                                                                                                                                              |
| `--radius-3xl`                                                                     | 0         | `rounded-3xl` unused, and its justifying comment is stale — it was kept as "Dialog's spec-specific radius", but the preset moved `dialog.tsx` to `rounded-4xl`. Also diverges from the preset (`*2.0` vs `*2.2`) |

Also drop the `@theme inline` mappings for each and the now-orphaned comment
blocks.

**Keep** `--radius-2xs` (4 uses) and `--radius-canvas` (8).

Verify: `pnpm build && pnpm test && pnpm knip`, then diff two screenshots of
`/dashboard` and `/builder/<id>` — they must be pixel-identical.

### Phase 2 — Typography, mechanical half · ~1 session · zero visual change

**158 sites**, exact 1:1 substitutions. `globals.css`'s own comments already
state the equivalence ("14/20 already matches Tailwind's `text-sm` exactly…
those sites see zero visual change"):

| From        | To        | Sites |
| ----------- | --------- | ----- |
| `t-body`    | `text-sm` | 124   |
| `t-caption` | `text-xs` | 34    |

Two rules while doing this:

1. **If a registry component already types the text, delete the class
   entirely** rather than substituting. `CardTitle`, `CardDescription`,
   `FieldTitle`, `FieldDescription`, `DropdownMenuLabel` and `SelectItem` all
   set their own type. `account-nav.tsx` is the reference — it renders the
   account name and email through `FieldTitle`/`FieldDescription` and carries
   no type class at all.
2. **8 sites pair the class with a weight** and must not lose it:
   `t-body font-medium` ×7 and `t-caption font-semibold` ×1. Grep
   `t-(body|caption) font-` before starting and handle those by hand —
   either keep the weight (`text-sm font-medium`) or move the text into a
   component that sets it.

Do it per file, heaviest first, so each commit is reviewable:
`onboarding-wizard.tsx` (12), `personal-details-form.tsx` (10),
`login-wizard.tsx` (9), `page.tsx` (8), `template-picker.tsx` (7),
`builder-header-bar.tsx` (7), then the tail.

Verify: screenshot diff per file. Any visual change means rule 2 was missed.

### Phase 3 — Elevation and hand-rolled markup · ~1 session · small visual change

- **`elev-1` (1), `elev-2` (5)** → the components' own `ring-1
ring-foreground/10` / `shadow-2xl`. base-maia uses rings, not shadows, and
  collapses nothing in dark mode.
- **`elev-paper` (8)** → keep for now. It is the document's shadow, same
  category as `--document`. Revisit in Phase 5.
- **38 raw `<button>`s outside `ui/`** → `Button` with the right variant.
  Expect most to be `variant="ghost" size="icon"`.
- **17 arbitrary `h-[…]`/`w-[…]`** → nearest theme step, or `size-*` where
  width equals height.
- **`--rhythm-*` (3 sites)** → plain Tailwind gaps, then delete all 7 tokens
  and the long comment block explaining the `max-w-2xl` collision. That
  warning stops mattering once the scale is gone.

Verify: `pnpm test` plus `pnpm test:e2e`. `e2e/sharing.spec.ts` is the one
that caught the original `max-w-2xl` regression — it must stay green.

### Phase 4 — Typography, the 39 that need a decision · needs sign-off first

No exact Tailwind step exists for these. **Decide before coding:**

| Class         | Current                        | Nearest steps                      | Sites |
| ------------- | ------------------------------ | ---------------------------------- | ----- |
| `t-h2`        | 22px/700                       | `text-xl` (20) or `text-2xl` (24)  | 15    |
| `t-label`     | 11px mono, uppercase, `0.14em` | no equivalent                      | 16    |
| `t-h1`        | 32px/700                       | `text-3xl` (30) or `text-4xl` (36) | 4     |
| `t-display`   | 64px/800                       | `text-6xl` (60)                    | 2     |
| `t-editorial` | 34px Instrument Serif          | brand-specific                     | 2     |

Three options:

- **(a) Snap to the nearest step.** Fully theme-driven; every heading shifts
  1–4px. Most faithful to "feel like the theme creator".
- **(b) Keep `t-label` and `t-editorial`, snap the rest.** These two are
  genuine brand signatures with no theme equivalent — the mono data label and
  the one serif statement per page. 18 of 39 sites stay.
- **(c) Keep all five.** Honest, but it means the type scale never becomes
  theme-driven, and Phase 4 is skipped.

**Recommendation: (b).** Headings are where the theme's personality lives, so
snapping them is the point. `t-label` and `t-editorial` are deliberate
brand decisions, documented in the brand guide, with no base-maia counterpart
to snap to — deleting them loses something the theme cannot give back.

### Phase 5 — Documentation · ~half a session

- Rewrite `docs/design-system.md`: it still documents Clay, 38px buttons and
  `rounded-lg` as canon. Replace the `colors`, `typography` and `components`
  sections with the preset's values; keep the `--document` / `--canvas`
  sections, which are still true.
- Update `.claude/skills/project-ui-rules/SKILL.md`:
  - §2 currently _mandates_ `t-*` for all page type. Invert it: component type
    first, Tailwind steps second, `t-*` only for whatever Phase 4 keeps.
  - §7 currently bans `shadow-*` in favour of `elev-*`. After Phase 3 only
    `elev-paper` survives; rewrite as "rings from components; `elev-paper`
    for the document".
  - Keep §0 (component internals are component-owned) and the
    required-ancestor table — both earned their place this week.
- Add a short note to `CLAUDE.md` pointing at this file for the migration
  state.

---

## 4. Rules that prevent regression

These are what let the preset leak in the first place.

1. **`className` is for layout, not styling.** The language switcher carried
   `border-none … shadow-none`, which subtracted the theme's own border and
   made the control look nothing like the preset. `w-36 shrink-0` is fine;
   `border-none` is not.
2. **Items always inside their Group.** `SelectItem` → `SelectGroup`,
   `DropdownMenuItem`/`DropdownMenuLabel` → `DropdownMenuGroup`. This is a
   Critical Rule in the official `shadcn` skill and it caused two separate
   bugs here — one a runtime crash, one a silent styling break (`p-1` lives
   only on `SelectGroup`).
3. **Run `pnpm dlx shadcn@latest docs <component>` before using a component.**
   The official skill is installed at `.claude/skills/shadcn` but is
   `user-invocable: false`, so it only auto-triggers — invoke it explicitly.
4. **Test the open state.** A test that only asserts a trigger proves nothing
   about a popup. Context-missing crashes only surface on open.

---

## 5. Risks

| Risk                                                                        | Mitigation                                                                                                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 2 looks mechanical but a `t-body font-semibold` silently loses weight | Screenshot-diff per file; grep for `t-body font-` before starting                                                                                                     |
| The résumé document accidentally follows the app theme                      | `--document` and the PDF renderer's literal white are explicitly out of scope; `e2e/` PDF snapshots guard it                                                          |
| `--rhythm-*` deletion re-triggers the `max-w-2xl` collision                 | Those tokens are deliberately _outside_ `@theme inline`; deleting them cannot collide. `e2e/sharing.spec.ts` is the guard                                             |
| Suite flakiness masks a real break                                          | `personal-details-form` and `auth/service` fail intermittently under full-suite load (pass in isolation). Fix or quarantine before Phase 2 so failures mean something |

---

## Appendix — refresh the numbers

```bash
# Token drift vs the preset (scaffold a probe, diff :root)
pnpm dlx shadcn@latest init --name probe --preset bbWSM4m --base base \
  --template next --no-monorepo -y

# Typography inventory
for c in t-display t-h1 t-h2 t-body t-caption t-label t-editorial; do
  printf "%-12s %s\n" "$c" "$(grep -rho "\b$c\b" --include='*.tsx' src/ | wc -l)"
done

# Files to sequence Phase 2
for f in $(grep -rlE '\bt-(body|caption)\b' --include='*.tsx' src/); do
  printf "%4s  %s\n" "$(grep -ohE '\bt-(body|caption)\b' $f | wc -l)" "$f"
done | sort -rn

# Everything else
grep -rho '\belev-[a-z0-9]*' --include='*.tsx' src/ | sort | uniq -c
grep -rh '<button' --include='*.tsx' src/ | grep -v 'components/ui/' | wc -l
grep -rho '\b[hw]-\[[0-9]*px\]' --include='*.tsx' src/ | wc -l
```
