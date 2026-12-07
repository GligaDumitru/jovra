---
name: project-ui-rules
description: Jovra's binding UI conventions — semantic color tokens, the t-* type scale, spacing and section rhythm, card/page/form patterns, radius and elevation tokens, and dark-mode requirements. Use for ANY work that touches UI, pages, components, layout, styling, Tailwind classes, theme tokens, or CSS in this repo — building a new page or component, editing an existing one, reviewing a diff that changes markup or classNames, or deciding how something should look. Applies before reaching for custom markup, a new color, a new font size, or a new spacing value.
---

# Jovra UI Rules

These are project-specific conventions, not shadcn canon. Where they disagree
with a general shadcn/Tailwind habit, **these win** — this file is the brief.

**Stack:** Next.js 16 App Router · React 19 · Tailwind **v4** (CSS-first, there
is no `tailwind.config.*`) · shadcn style `base-maia` on `@base-ui/react`
primitives (**not Radix** — no `asChild`/`Slot`).

Theme lives in `src/app/globals.css`: an `@theme inline` block maps tokens to
utilities, `:root` / `.dark` hold the values. Full spec: `docs/design-system.md`.

---

## 0. Scope: these rules govern _your_ markup

Everything below applies to the markup you write — pages, feature components,
anything outside `src/components/ui/`.

Files **inside `src/components/ui/`** are vendored registry output. They
legitimately carry things banned elsewhere: raw type utilities (`text-sm`,
`font-medium`), `shadow-2xl`, `ring-1 ring-foreground/5`, `cursor-default`,
`gap-2.5`, `py-2.5`. That is the component's own styling contract, generated
to match `base-maia`. **Don't "fix" it to satisfy these rules** — you would
diff against the registry for no gain and lose the next `shadcn add` update.

The boundary: a utility inside a `src/components/ui/` component is
component-owned. The same utility in a page or feature component is a
violation. When you consume a component, you follow these rules; when you
regenerate one from the registry, it follows the registry's.

---

## 1. Color — semantic tokens only

Use the token utilities. Never a raw palette class, never a hex, never a
`style={{ color }}` for anything themeable.

```
bg-background      text-foreground        border-border
bg-card            text-card-foreground   border-input
bg-popover         text-popover-foreground  ring-ring
bg-primary         text-primary-foreground
bg-secondary       text-secondary-foreground
bg-muted           text-muted-foreground
bg-accent          text-accent-foreground
bg-destructive     text-destructive
text-success       text-info
bg-canvas          bg-document            border-document-rule
```

**Banned:** `gray-*` `slate-*` `neutral-*` `zinc-*` `stone-*` (any
`bg-`/`text-`/`border-`/`ring-` prefix), `bg-white`, `bg-black`, hex or
`rgb()` in a `className`, and arbitrary color values like `text-[#6b6a66]`.

Three project-specific tokens carry meaning — don't substitute them:

| Token             | Means                                                            | Dark mode           |
| ----------------- | ---------------------------------------------------------------- | ------------------- |
| `--canvas`        | the surface a document _sits on_ (builder preview, dashboard bg) | darkens             |
| `--document`      | the résumé/cover-letter page itself                              | **stays `#ffffff`** |
| `--document-rule` | hairlines inside a document                                      | **stays `#eae7e2`** |

`--document` / `--document-rule` are re-pinned to the same values inside
`.dark` on purpose. The document is the artifact the product _produces_, not
the product's chrome — it never inverts. Don't "fix" that.

`--primary-hover` exists; use `hover:bg-primary-hover`, don't invent
`hover:bg-primary/90`.

### The clay seed

Every accent tint derives from one seed via `color-mix`:

```
--clay → --clay-press · --clay-lift · --clay-hi · --clay-wash · --clay-deep
```

Never hard-code a tint of clay. If you need a new one, add a derived token to
`globals.css` — don't inline `color-mix` or a literal at the call site.

---

## 2. Typography — the `t-*` scale

Seven classes, defined in `globals.css`. These are the **only** way to set
type on page content. Real usage counts in parentheses.

| Class         | Size / weight                        | Use for                                  |
| ------------- | ------------------------------------ | ---------------------------------------- |
| `t-display`   | 64px / 800                           | one hero number or wordmark per page (2) |
| `t-h1`        | 32px / 700                           | the page's single `<h1>` (3)             |
| `t-h2`        | 22px / 700                           | section headings (15)                    |
| `t-body`      | 14px / 400                           | default body and UI text (128)           |
| `t-caption`   | 12px / 400                           | meta, helper, timestamps (36)            |
| `t-label`     | 11px / 500 mono, uppercase, `0.14em` | data labels only (16)                    |
| `t-editorial` | 34px Instrument Serif                | **at most one per page** (2)             |

**Don't** write `text-sm`, `text-xs`, `text-[13px]`, `text-2xl`,
`font-bold`, or `tracking-tight` on page content. If a size seems missing,
it isn't — pick the nearest `t-*`.

**Exception — component internals.** See §0.

**Prefer a component's own type over `t-*` when one fits.** If the text
belongs inside a registry component that already types it — `CardTitle`,
`CardDescription`, `FieldTitle`, `FieldDescription`, `DropdownMenuLabel` —
use that component and add no type class at all. A re-theme then moves that
text with the system; a `t-*` override would pin it to the old scale.
`account-nav.tsx` is the reference: it renders the account name and email
through `FieldTitle` / `FieldDescription` and carries no `t-*` anywhere.

Reach for `t-*` when the text is yours — page headings, body copy, captions
and labels in your own layout, where no component owns it.

`t-label` is mono + uppercase by design and is for data labels — not for
decorative eyebrows above headings.

---

## 3. Spacing — two tiers, kept separate

This is the one rule people break. The project runs **two** spacing systems
with different jobs, and `globals.css` carries a long comment explaining why.

### Tier 1 — micro-spacing (Tailwind units)

For gaps _inside_ a component: icon-to-text, label-to-input, button rows.

**Allowed:** `0.5` `1` `1.5` `2` `4` `6` `8`. Avoid `3` `5` `7` and
arbitrary values.

Two steps below `2` are sanctioned because they are load-bearing, not
because the scale is loose:

- `1.5` — the label→input gap (39 call sites).
- `0.5` — the 2px inset of a control sitting inside a track, e.g. the
  theme segmented control's `gap-0.5` / `p-0.5` in `account-nav.tsx`
  (7 call sites). Not for layout.

### Tier 2 — section rhythm (`--rhythm-*`)

For space _between_ sections and page regions. Consumed via Tailwind v4's
arbitrary-value shorthand:

```tsx
<div className="flex flex-col gap-(--rhythm-lg)">
```

| Token                       | Value         |
| --------------------------- | ------------- |
| `--rhythm-xs` / `sm` / `md` | 8 / 12 / 20px |
| `--rhythm-lg`               | 28px          |
| `--rhythm-xl` / `2xl`       | 40 / 56px     |
| `--rhythm-section`          | 88px          |

**Never move these into `@theme inline`.** Tailwind v4 resolves `max-w-*`,
`w-*` and `h-*` T-shirt sizes from the `--spacing-<key>` namespace — the same
`xs/sm/md/lg/xl/2xl` keys. Registering them as theme keys silently redefined
`max-w-2xl` and collapsed the share-page card to 56px wide. `e2e/sharing.spec.ts`
caught it. They are plain `:root` properties so they _cannot_ collide.

Don't push micro-gaps onto the rhythm scale or vice versa — they encode
different semantics.

### Always `gap-*`

Use `gap-*` on a flex/grid parent. **Never** `space-y-*` / `space-x-*`, and
never margins between siblings. Use `size-*` when width equals height
(`size-9`, not `w-9 h-9`).

---

## 4. Standard patterns

### Page shell

Every page's `<main>` is `px-6`. Nothing else is negotiable about horizontal
padding.

```tsx
// Centered single-column page (auth, account, errors)
<main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12 pb-24 lg:pb-12">

// Content page with a measure
<main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">

// Page whose subject is a document — sits on canvas
<main className="flex flex-1 flex-col items-center gap-6 bg-canvas px-6 py-12">
```

Vertical padding is `py-8` / `py-10` / `py-12`. The `pb-24 lg:pb-12` tail
clears the mobile bottom bar — keep it on pages that have one.

Inner measures: `max-w-sm` for forms and detail lists, `max-w-3xl` for
content, `max-w-6xl` for grids.

### Card

`Card` already supplies its own padding via `--card-spacing` (24px, or 16px
with `size="sm"`) and `rounded-2xl` + `ring-1 ring-foreground/10`.

```tsx
<Card>
  <CardHeader>
    <CardTitle>…</CardTitle>
    <CardDescription>…</CardDescription>
  </CardHeader>
  <CardContent>…</CardContent>
</Card>
```

**Do not** add `p-6`, `gap-4`, `rounded-*` or a shadow to a `Card`. Setting
padding on it double-pads; setting `rounded-*` breaks the nested
`*:[img:first-child]:rounded-t-xl` rules. For a denser card use
`size="sm"`, not a className override.

### Forms

react-hook-form + zod directly. There is **no** `Form`/`FormField`
component in this project and you should not add one. 13 components use
`zodResolver`; 11 set `mode: "onTouched"`; 6 set `noValidate`. Write new forms
to the full shape below — it is the convention the majority already follow:

```tsx
const {
  register,
  handleSubmit,
  formState: { errors, isSubmitting },
} = useForm<Input>({
  resolver: zodResolver(schema),
  mode: "onTouched",
});

<form onSubmit={handleSubmit(onSubmit)} noValidate className="flex w-full flex-col gap-4">
  <div className="flex flex-col gap-1.5">
    <Label htmlFor="name">{labels.name}</Label>
    <Input
      id="name"
      aria-invalid={!!errors.name}
      aria-describedby={errors.name ? "name-error" : undefined}
      {...register("name")}
    />
    {errors.name && (
      <p id="name-error" className="t-body text-destructive">
        {errors.name.message}
      </p>
    )}
  </div>
</form>;
```

Non-negotiable bits: `noValidate` on the form · `mode: "onTouched"` ·
field wrapper `flex flex-col gap-1.5` · form root `gap-4` · `htmlFor`/`id`
pairing · `aria-invalid` + `aria-describedby` on error · field errors as
`t-body text-destructive` · server errors additionally get
`role="alert" aria-live="polite"`.

---

## 5. Components — use what exists

Check `src/components/ui/` before writing markup. Currently available:

```
button  card  checkbox  chip  dialog  empty-state  input  label
loading  range-slider  select  sheet  textarea  toast  toggle
```

- Use built-in variants first: `variant="outline"`, `size="sm"`. In this app
  `outline` is the default _action_ button (29 sites) and `ghost` carries
  icon and toolbar buttons (48 sites); `default`/clay is reserved for the one
  primary action on a surface.
- Dialogs → `dialog.tsx`. Side panels → `sheet.tsx`. Notifications →
  `toast.tsx`. Empty states → `empty-state.tsx`. Spinners → `loading.tsx`.
  Never hand-roll these.
- **Compose, don't fork.** Wrap a primitive; don't edit `src/components/ui/*`
  to serve one call site.
- Custom components take `className` and merge it last via `cn()` so the
  caller wins.
- Add a `data-slot="…"` to each semantic element in a new component.
- Variants go through `cva()` + `VariantProps`.
- Icons: `lucide-react`.
- Base UI, not Radix — no `asChild`, no `Slot`.

### When the component you need doesn't exist yet

**Never import `@base-ui/react` outside `src/components/ui/`.** Those
primitives are unstyled — using one at a call site means hand-writing the
styling the registry would have given you, and it silently drifts from the
system. This is not hypothetical: `account-nav.tsx` did exactly that for the
account dropdown and ended up with a copy of `DropdownMenuContent` at
`rounded-lg` / `shadow-md` / `ring-foreground/10` against the registry's
`rounded-2xl` / `shadow-2xl` / `ring-foreground/5`, plus the item classes
duplicated across two elements.

The order to work in:

1. **Check `src/components/ui/`** — it may already be there.
2. **Search the registry:** `pnpm dlx shadcn@latest search @shadcn --query <term>`.
3. **Install it:** `pnpm dlx shadcn@latest add @shadcn/<name>` — it arrives in
   `base-maia` style, tokenized, with `data-slot`s. Then run Prettier on it:
   registry output ships without semicolons or trailing commas and will
   otherwise fight lint-staged.
4. **Only if the registry has nothing**, wrap the primitive — but put the
   wrapper _in `src/components/ui/`_, not at the call site.

Verify generated files before committing. Registry sources sometimes
reference shadcn's own docs app (e.g. `IconPlaceholder` from
`@/app/(create)/components/...`); the CLI normally rewrites those to your
`lucide` icons, but check.

Never `--overwrite` an existing component.

### Some parts require their parent

Base UI parts read React context from a required ancestor and **throw at
runtime** when it is missing — they do not degrade. These crashes are
invisible to typechecking and to any test that never opens the component.

Known pairings in this project:

| Part                                                | Required ancestor                                 |
| --------------------------------------------------- | ------------------------------------------------- |
| `DropdownMenuLabel`                                 | `DropdownMenuGroup` (or `DropdownMenuRadioGroup`) |
| `DropdownMenuRadioItem`                             | `DropdownMenuRadioGroup`                          |
| `DropdownMenuSubTrigger` / `DropdownMenuSubContent` | `DropdownMenuSub`                                 |
| `ToggleGroupItem`                                   | `ToggleGroup`                                     |
| `AvatarImage` / `AvatarFallback` / `AvatarBadge`    | `Avatar`                                          |

So: **test the open state.** A test that only asserts the trigger proves
nothing about the popup. `account-nav.test.tsx` has a "when the menu is
open" block that clicks the trigger and asserts the rendered content —
`DropdownMenuLabel` without its group shipped precisely because that block
did not exist.

Note for popup tests: mock `next/navigation` with **both** `usePathname`
and `useRouter`. `next/link` needs `useRouter` as soon as a
`DropdownMenuLinkItem` renders, and the resulting error reads like a popup
problem rather than a missing mock.

### Extending a registry component

Adding an export to a `src/components/ui/` file is fine when the registry
has a gap — `dropdown-menu.tsx` carries a project-added
`DropdownMenuLinkItem` because the registry wraps Base UI's `Item` but not
its `LinkItem`, which menus containing links need. Mark such additions with a
comment saying they are project additions, and share the styling constant
with the sibling the registry _does_ provide so the two cannot drift.

### `cn` import path

Components under `src/components/ui/` currently `import { cn } from "cn"`.
Everything else imports from `@/lib/utils` (which re-exports it). In new code
outside `ui/`, use `@/lib/utils`.

---

## 6. Radius

One knob: `--radius` (10px). Everything derives from it. Use the named
utilities, never `rounded-[8px]`.

| Utility              | Value     | Typical use                               |
| -------------------- | --------- | ----------------------------------------- |
| `rounded-2xs` / `xs` | 3 / 5px   | chips, tiny affordances                   |
| `rounded-sm` / `md`  | 6 / 8px   | compact controls                          |
| `rounded-lg`         | 10px      | base                                      |
| `rounded-xl` / `2xl` | 14 / 18px | cards, toasts                             |
| `rounded-3xl`        | 20px      | dialogs                                   |
| `rounded-4xl`        | 26px      | pills — buttons and inputs in `base-maia` |
| `rounded-canvas`     | 16px      | preview-panel wrappers                    |

Never repoint an existing step's multiplier — `rounded-2xl` at 18px is
load-bearing for `toast.tsx`.

---

## 7. Elevation

Use `elev-1`, `elev-2`, or `elev-paper`. **Not** `shadow-sm`/`shadow-lg`/
`shadow-[…]`.

These collapse to a `1px solid var(--border)` hairline in dark mode —
a glow carried into dark mode is a bug. `elev-paper` is reserved for the
document sitting on `--canvas`.

---

## 8. Dark mode

Every page and component must work in both themes. `next-themes` with the
`.dark` class; `@custom-variant dark (&:is(.dark *))`.

- Semantic tokens handle this automatically. If you catch yourself writing a
  `dark:` variant for a _color_, the real fix is almost always a token.
- Legitimate `dark:` uses: opacity and border tweaks
  (`dark:hover:bg-muted/50`, `dark:aria-invalid:ring-destructive/40`).
- `--primary-foreground` in dark is Ink on lifted accent, never Paper —
  Paper measures 2.9:1. Don't swap it.
- `--document` / `--document-rule` stay paper. See §1.
- Verify both themes before calling UI work done.

---

## 9. Accessibility floor

- Semantic HTML — a button is a `<button>`.
- Visible `focus-visible:` state on every interactive element.
- Touch targets ≈44px on mobile.
- `min-w-0` on flex children that hold text, or they overflow.
- Mobile-first; layer `md:` / `lg:` upward.
- Honor `prefers-reduced-motion` for transform animations.

---

## 10. Copy

User-facing strings go through `next-intl` (`useTranslations` /
`getTranslations`), or are passed in as a `labels` prop from a server
component. Don't hardcode display strings in a component.

---

## Known debt

Don't copy these; fix them if you're already in the file.

- `src/app/dev/margins-panel/margins-panel-demo.tsx` — `text-neutral-900`,
  `border-neutral-200`, `bg-white`, `bg-neutral-50`. Dev-only route.
- `src/components/builder/resume-pager.tsx:26` — `bg-zinc-900/90 text-white
shadow-lg`.
- Six error messages use `t-caption text-destructive`; the convention is
  `t-body` (33 sites).
- 7 of the 13 rhf forms are missing `noValidate`, and 2 are missing
  `mode: "onTouched"`.
- `shadow-lg` / `shadow-sm` / `shadow-md` / `shadow-2xl` still appear in a
  handful of places that should be `elev-*`.

---

## After you build

Run the `shadcn-component-review` skill on new or modified UI, then fix what
it flags. It audits structure, spacing, tokens, composability and a11y from
the opposite direction to this file.

Note that review skill checks _shadcn canon_; this file is _project canon_.
Where they differ — its universal spacing rule omits `1.5`, and its `cn()`
guidance assumes `@/lib/utils` everywhere — this file wins.
