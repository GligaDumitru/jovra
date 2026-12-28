// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConflictAnnouncer } from "@/components/builder/conflict-announcer";
import { SectionConflictBanner } from "@/components/builder/section-conflict-banner";

function controls(overrides = {}) {
  return {
    conflict: { version: 2, value: [] },
    changedAgain: false,
    resolving: false,
    loadNewer: vi.fn(),
    keepMine: vi.fn(async () => {}),
    ...overrides,
  };
}

// Spec 0014, AC-3 and AC-5.
describe("SectionConflictBanner", () => {
  it("shows nothing without a conflict", () => {
    render(<SectionConflictBanner controls={controls({ conflict: null })} />);
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("offers both choices, and moves focus to itself once answered", async () => {
    const open = controls();
    const { rerender, container } = render(<SectionConflictBanner controls={open} />);
    expect(
      screen.getByRole("group", { name: "Changed in another tab or device" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Keep my version" }));
    expect(open.keepMine).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Load newer version" }));
    expect(open.loadNewer).toHaveBeenCalledTimes(1);

    rerender(<SectionConflictBanner controls={controls({ conflict: null })} />);
    expect(container.firstChild).toHaveFocus();
  });

  it("does not take focus when a conflict opens or settles by itself", () => {
    const { rerender } = render(<SectionConflictBanner controls={controls({ conflict: null })} />);
    rerender(<SectionConflictBanner controls={controls()} />);
    expect(document.body).toHaveFocus();
    rerender(<SectionConflictBanner controls={controls({ conflict: null })} />);
    expect(document.body).toHaveFocus();
  });

  it("disables both buttons while keep mine runs, and says when it changed again", () => {
    render(<SectionConflictBanner controls={controls({ resolving: true, changedAgain: true })} />);
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveAttribute("aria-disabled", "true");
    }
    expect(screen.getByText(/changed once more/)).toBeInTheDocument();
  });
});

describe("ConflictAnnouncer", () => {
  it("is always there, and names each section in conflict", () => {
    const { rerender } = render(<ConflictAnnouncer conflicts={[]} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    rerender(
      <ConflictAnnouncer
        conflicts={[
          { section: "links", changedAgain: false },
          { section: "customSections", changedAgain: true },
        ]}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      /Links: not saved.*Custom sections: still/,
    );
  });
});
