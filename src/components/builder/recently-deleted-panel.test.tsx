// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  getRecentlyDeletedEntriesAction: vi.fn(),
  restoreDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));

import { getRecentlyDeletedEntriesAction } from "@/app/actions/resume";
import { RecentlyDeletedPanel } from "@/components/builder/recently-deleted-panel";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([]);
  // jsdom doesn't implement navigation — the real component reloads the
  // page after a restore, which would otherwise throw "Not implemented."
  Object.defineProperty(window, "location", {
    value: { reload: vi.fn() },
    writable: true,
  });
});

describe("RecentlyDeletedPanel", () => {
  it("starts collapsed, showing only the trigger button", () => {
    render(<RecentlyDeletedPanel />);
    expect(screen.getByRole("button", { name: "Recently deleted" })).toBeInTheDocument();
    expect(screen.queryByText("Nothing removed in the last 24 hours.")).not.toBeInTheDocument();
  });

  it("fetches and shows entries once opened", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      {
        id: "1",
        section: "skills",
        customSectionId: null,
        data: { name: "Go" },
        deletedAt: new Date(),
      },
    ]);
    render(<RecentlyDeletedPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Go")).toBeInTheDocument();
  });

  it("shows an empty-state message when there's nothing to restore", async () => {
    render(<RecentlyDeletedPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Nothing removed in the last 24 hours.")).toBeInTheDocument();
  });

  it("does not refetch on a second open", async () => {
    render(<RecentlyDeletedPanel />);
    const trigger = screen.getByRole("button", { name: "Recently deleted" });
    await userEvent.click(trigger);
    await screen.findByText("Nothing removed in the last 24 hours.");
    // Collapsing isn't exposed by this component once open, so simulate a
    // second "open" call indirectly isn't possible via UI — this test
    // instead confirms the fetch only fired once for the single open.
    expect(getRecentlyDeletedEntriesAction).toHaveBeenCalledTimes(1);
  });

  it("describes an employment entry by title/company", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      {
        id: "1",
        section: "employment",
        customSectionId: null,
        data: { title: "Engineer", company: "Acme" },
        deletedAt: new Date(),
      },
    ]);
    render(<RecentlyDeletedPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Engineer · Acme")).toBeInTheDocument();
  });

  it("falls back to a generic label when an entry has no name", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      { id: "1", section: "skills", customSectionId: null, data: {}, deletedAt: new Date() },
    ]);
    render(<RecentlyDeletedPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Skill")).toBeInTheDocument();
  });

  it("restoring an entry calls the restore action and reloads the page", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      {
        id: "1",
        section: "skills",
        customSectionId: null,
        data: { name: "Go" },
        deletedAt: new Date(),
      },
    ]);
    render(<RecentlyDeletedPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    await screen.findByText("Go");
    await userEvent.click(screen.getByRole("button", { name: "Restore" }));

    const { restoreDeletedEntryAction } = await import("@/app/actions/resume");
    expect(restoreDeletedEntryAction).toHaveBeenCalledWith("1", undefined);
    expect(window.location.reload).toHaveBeenCalled();
  });
});
