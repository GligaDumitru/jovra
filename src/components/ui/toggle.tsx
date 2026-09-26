"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { cn } from "@/lib/utils";

// Brand identity rollout (Epic 4) — new primitive, no usage sites yet.
// 38×22 pill, 18px knob. share-dialog.tsx's on/off state today uses a
// plain text-label Button ("Sharing off"/"Sharing on") — that's real
// screen work to migrate (a behavior decision, not just a restyle: does
// the label move to a sibling, does the toggle alone communicate state
// clearly enough), out of scope for this foundation PR.
function Toggle({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="toggle"
      className={cn(
        "relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full border border-input bg-muted transition-colors outline-none focus-visible:shadow-[0_0_0_2px_var(--background),0_0_0_5px_var(--ring)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-primary data-checked:bg-primary",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="toggle-thumb"
        className="block size-[18px] translate-x-0.5 rounded-full bg-background transition-transform dark:bg-foreground data-checked:translate-x-[17px] dark:data-checked:bg-primary-foreground"
      />
    </SwitchPrimitive.Root>
  );
}

export { Toggle };
