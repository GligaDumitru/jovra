import "server-only";

import { EXPORT_LEASE_MS } from "./export-lease";

// At most this many PDF renders run at once on one server instance (spec
// 0006, AC-15). With Fluid Compute one instance serves many requests at
// once, and each Chromium takes a few hundred MB, so the per caller lease
// alone does not bound one instance's memory.
export const MAX_RENDERS_PER_INSTANCE = 2;

export type RenderSlot = { id: symbol; expiresAt: number };

// Kept on globalThis like src/lib/db.ts: the build loads this module once
// for pages and once for route handlers, so module state is not shared.
declare global {
  var __jovraRenderSlots: RenderSlot[] | undefined;
}

function slots(): RenderSlot[] {
  globalThis.__jovraRenderSlots ??= [];
  return globalThis.__jovraRenderSlots;
}

// Takes a slot, or returns null when the instance is full. Synchronous, with
// no await between the count and the push, so two requests on one instance
// cannot both pass at one free slot. A slot leaked by a killed invocation
// frees itself after EXPORT_LEASE_MS, like the lease.
export function takeRenderSlot(now: number = Date.now()): RenderSlot | null {
  const live = slots().filter((slot) => slot.expiresAt > now);
  if (live.length >= MAX_RENDERS_PER_INSTANCE) {
    globalThis.__jovraRenderSlots = live;
    return null;
  }
  const slot: RenderSlot = { id: Symbol("render-slot"), expiresAt: now + EXPORT_LEASE_MS };
  live.push(slot);
  globalThis.__jovraRenderSlots = live;
  return slot;
}

// Frees this slot only, so a second release frees nothing else.
export function releaseRenderSlot(slot: RenderSlot): void {
  globalThis.__jovraRenderSlots = slots().filter((held) => held.id !== slot.id);
}
