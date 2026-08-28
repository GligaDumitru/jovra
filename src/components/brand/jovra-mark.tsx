import type { SVGProps } from "react";

/* The Jovra brandmark. Three ascending forms: two settled blocks and a rising
   page cut on the diagonal. Uses currentColor — set colour on the parent.
   `flat` drops the opacity steps; required below 32px, where three tones
   stop separating. */

export function JovraMark({
  size = 24,
  flat = false,
  ...props
}: { size?: number; flat?: boolean } & SVGProps<SVGSVGElement>) {
  const isFlat = flat || size < 32;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <rect
        x="4"
        y="30"
        width="11"
        height="14"
        rx="3"
        fill="currentColor"
        opacity={isFlat ? 1 : 0.45}
      />
      <rect
        x="18.5"
        y="22"
        width="11"
        height="22"
        rx="3"
        fill="currentColor"
        opacity={isFlat ? 1 : 0.7}
      />
      <path d="M33 44V12L44 4v40H33z" fill="currentColor" />
    </svg>
  );
}

/* Horizontal lockup. Gap is fixed at 0.28x the mark height — do not eyeball it.
   Minimum rendered mark size in a lockup is 20px. */

export function JovraLockup({ size = 24 }: { size?: number }) {
  return (
    <span className="inline-flex items-center" style={{ gap: size * 0.28 }}>
      <JovraMark size={size} />
      <span
        className="font-sans leading-none font-extrabold"
        style={{ fontSize: size * 1.55, letterSpacing: "-0.04em" }}
      >
        Jovra
      </span>
    </span>
  );
}

/* App tile / favicon source. Ink tile, accent mark, radius = 22% of size. */

export function JovraTile({ size = 64 }: { size?: number }) {
  return (
    <span
      className="inline-grid place-items-center bg-[#171614]"
      style={{ width: size, height: size, borderRadius: size * 0.22 }}
    >
      <JovraMark size={size * 0.58} className="text-primary" />
    </span>
  );
}
