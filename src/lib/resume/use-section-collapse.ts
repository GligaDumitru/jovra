import { useState } from "react";

// Which builder sections are collapsed. Lifted into one place rather than
// owned per section, so one "Collapse all" toggle controls every section at
// once. `keys` is every section on screen, in order.
export function useSectionCollapse(keys: string[]) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const allCollapsed = keys.every((key) => collapsed.has(key));

  function toggle(key: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function toggleAll() {
    setCollapsed(allCollapsed ? new Set() : new Set(keys));
  }

  // Expands, never collapses: the mobile section nav wants "make sure this
  // is visible", not a toggle.
  function expand(key: string) {
    setCollapsed((current) => {
      if (!current.has(key)) {
        return current;
      }
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  }

  return {
    isCollapsed: (key: string) => collapsed.has(key),
    allCollapsed,
    toggle,
    toggleAll,
    expand,
  };
}
