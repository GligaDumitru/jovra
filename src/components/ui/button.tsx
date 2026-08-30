import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Brand identity rollout (docs/restyle-backlog.md, Epic 5): sizes now match
// the spec's sm 32px / md 38px / lg 44px (this project's own "default" size
// slots into the md role, since every existing call site that doesn't pass
// size="sm"/"lg" expects the mid-sized button, not a fourth distinct size),
// radius 10 (8 at sm), weight 600. "primary" in the spec is this component's
// existing "default" variant name — kept, not renamed, since renaming would
// touch every one of the 70+ call sites across the app for a label-only
// change with zero visual difference. "outline" now carries the spec's one
// "secondary" definition (bordered, --card bg) — it's the de facto default-
// action button everywhere in this codebase (21 call sites vs 0 for
// "secondary" itself). "secondary" is deliberately kept visually distinct
// from "outline", not merged into an identical look: four existing call
// sites (description-editor/cover-letter-editor toolbar toggles, the
// template picker, the font-size picker) all use the exact pattern
// `variant={selected ? "secondary" : "outline"/"ghost"}` to mean "this is
// the selected option in a group" — collapsing the two variants to
// identical classes would silently remove that visual signal. --muted fill
// + semibold text is the same "active" treatment the spec itself already
// defines for Nav item's active state, reused here for the same meaning.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-[10px] border border-transparent bg-clip-padding font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] outline-none select-none focus-visible:shadow-[0_0_0_2px_var(--background),0_0_0_5px_var(--ring)] active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover disabled:bg-[var(--clay-wash)] disabled:text-[#b49785] disabled:opacity-100 dark:disabled:bg-[#2e2a27] dark:disabled:text-[#6b6a66]",
        outline:
          "border-border bg-card text-foreground hover:border-[#c9c7c1] aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:border-[#45423d]",
        secondary:
          "border-transparent bg-secondary font-semibold text-secondary-foreground hover:bg-secondary/80",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-[38px] gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "h-6 gap-1 rounded-[8px] px-2 text-xs in-data-[slot=button-group]:rounded-[10px] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-[32px] gap-1 rounded-[8px] px-3 text-xs in-data-[slot=button-group]:rounded-[10px] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-[44px] gap-1.5 px-[22px] text-[15px] has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        icon: "size-[38px]",
        "icon-xs":
          "size-6 rounded-[8px] in-data-[slot=button-group]:rounded-[10px] [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-[32px] rounded-[8px] in-data-[slot=button-group]:rounded-[10px]",
        "icon-lg": "size-[44px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
