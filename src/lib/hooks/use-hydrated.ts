import { useSyncExternalStore } from "react";

// Nothing to subscribe to: the answer only changes once, from the server
// snapshot to the client one, and React handles that switch itself.
function subscribe() {
  return () => {};
}

// `false` in the server HTML and during hydration, `true` once React has
// taken over this tree in the browser (spec 0012, AC-6). Reads no globals.
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
