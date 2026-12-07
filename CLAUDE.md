@AGENTS.md

# Comments

Comment the decision, never the mechanism.

**Don't** restate what a library already documents, or narrate what the code
plainly says. No comment explaining that `items` feeds `SelectValue`, that
`SelectGroup` wraps items, what a `useState` holds, or what a well-named
function does. If a reader can learn it from the library's own docs or from
reading the next line, it does not belong in the file.

**Do** record what the code cannot say for itself:

- why a specific value was chosen, when the obvious one was rejected
- a constraint discovered the hard way (a regression, a test that caught it)
- a deliberate deviation from the normal pattern, and what breaks without it
- a cross-file coupling that nothing enforces

One or two lines. If the explanation needs a paragraph, the code probably
needs restructuring, or the reasoning belongs in `docs/`.

# UI rules

All UI work in this repo follows **`.claude/skills/project-ui-rules`** — read it
before building or editing any page, component, layout or styling. It is the
project's brief and it overrides generic shadcn/Tailwind habits where they
disagree.

The short version: semantic color tokens only (never `gray-*`/`slate-*`/
`neutral-*`/hex), the `t-*` type scale for all page type, `gap-*` never
`space-y-*`, micro-spacing on `1/1.5/2/4/6/8` and section rhythm on
`--rhythm-*`, `elev-*` never `shadow-*`, existing components from
`@/components/ui` before custom markup, and both themes working.

**After building any new page or component, run the `shadcn-component-review`
skill and fix what it flags.**

Two notes on the other installed UI skills:

- `shadcn` (official) is the authority on the CLI, registries and adding
  components. This project is `base-maia` style on `@base-ui/react` primitives
  — **not Radix**, so no `asChild`/`Slot`.
- `frontend-design` is for greenfield and marketing surfaces where a visual
  direction is still open. Don't apply it to product chrome: it treats
  warm-cream-plus-clay as a generic default, which is precisely Jovra's
  settled brand. The palette is not up for redesign.
