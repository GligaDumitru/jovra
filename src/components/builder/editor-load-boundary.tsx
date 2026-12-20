"use client";

import { Component, type ReactNode } from "react";

// Catches a description editor chunk that failed to load twice (spec 0010,
// AC-5) and shows the fallback (the read only stand in plus a note) in its
// place. One per field, so the rest of the form keeps working. It never
// resets: the failed import is cached, so only a reload can fix it.
export class EditorLoadBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
