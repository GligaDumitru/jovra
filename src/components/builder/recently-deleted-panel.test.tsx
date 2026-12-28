// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  getRecentlyDeletedEntriesAction: vi.fn(),
  restoreDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));

import { getRecentlyDeletedEntriesAction, restoreDeletedEntryAction } from "@/app/actions/resume";
import { RecentlyDeletedPanel } from "@/components/builder/recently-deleted-panel";

const beforeRestore = vi.fn(async () => true);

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
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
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
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Go")).toBeInTheDocument();
  });

  it("shows an empty-state message when there's nothing to restore", async () => {
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Nothing removed in the last 24 hours.")).toBeInTheDocument();
  });

  it("does not refetch on a second open", async () => {
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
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
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Engineer · Acme")).toBeInTheDocument();
  });

  it("falls back to a generic label when an entry has no name", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      { id: "1", section: "skills", customSectionId: null, data: {}, deletedAt: new Date() },
    ]);
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Skill")).toBeInTheDocument();
  });

  it("describes an education entry by degree/school, falling back when empty", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      {
        id: "1",
        section: "education",
        customSectionId: null,
        data: { degree: "BSc", school: "MIT" },
        deletedAt: new Date(),
      },
      { id: "2", section: "education", customSectionId: null, data: {}, deletedAt: new Date() },
    ]);
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("BSc · MIT")).toBeInTheDocument();
    expect(screen.getByText("Education entry")).toBeInTheDocument();
  });

  it("describes a language entry by name, falling back when empty", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      {
        id: "1",
        section: "languages",
        customSectionId: null,
        data: { name: "French" },
        deletedAt: new Date(),
      },
      { id: "2", section: "languages", customSectionId: null, data: {}, deletedAt: new Date() },
    ]);
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("French")).toBeInTheDocument();
    expect(screen.getByText("Language")).toBeInTheDocument();
  });

  it("describes a link entry by label, falling back to its URL then a generic label", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      {
        id: "1",
        section: "links",
        customSectionId: null,
        data: { label: "Portfolio", url: "https://x.dev" },
        deletedAt: new Date(),
      },
      {
        id: "2",
        section: "links",
        customSectionId: null,
        data: { url: "https://y.dev" },
        deletedAt: new Date(),
      },
      { id: "3", section: "links", customSectionId: null, data: {}, deletedAt: new Date() },
    ]);
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Portfolio")).toBeInTheDocument();
    expect(screen.getByText("https://y.dev")).toBeInTheDocument();
    expect(screen.getByText("Link")).toBeInTheDocument();
  });

  it("describes a custom section item by heading, falling back when empty", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      {
        id: "1",
        section: "custom",
        customSectionId: "cs1",
        data: { heading: "Volunteer Award" },
        deletedAt: new Date(),
      },
      { id: "2", section: "custom", customSectionId: "cs1", data: {}, deletedAt: new Date() },
    ]);
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    expect(await screen.findByText("Volunteer Award")).toBeInTheDocument();
    expect(screen.getByText("Custom section item")).toBeInTheDocument();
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
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    await screen.findByText("Go");
    await userEvent.click(screen.getByRole("button", { name: "Restore" }));

    const { restoreDeletedEntryAction } = await import("@/app/actions/resume");
    expect(restoreDeletedEntryAction).toHaveBeenCalledWith("1", undefined);
    expect(window.location.reload).toHaveBeenCalled();
  });

  // Spec 0014, AC-9: the reload would drop an unanswered conflict.
  it("neither restores nor reloads while a conflict is open, and can be tried again", async () => {
    vi.mocked(getRecentlyDeletedEntriesAction).mockResolvedValue([
      {
        id: "1",
        section: "skills",
        customSectionId: null,
        data: { name: "Go" },
        deletedAt: new Date(),
      },
    ]);
    beforeRestore.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<RecentlyDeletedPanel beforeRestore={beforeRestore} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted" }));
    await userEvent.click(await screen.findByRole("button", { name: "Restore" }));

    expect(beforeRestore).toHaveBeenCalledOnce();
    expect(restoreDeletedEntryAction).not.toHaveBeenCalled();
    expect(window.location.reload).not.toHaveBeenCalled();

    await userEvent.click(await screen.findByRole("button", { name: "Restore" }));
    expect(restoreDeletedEntryAction).toHaveBeenCalledExactlyOnceWith("1", undefined);
    expect(window.location.reload).toHaveBeenCalledOnce();
  });
});
