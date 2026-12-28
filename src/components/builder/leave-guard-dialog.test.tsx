// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const router = { push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { LeaveGuardDialog } from "@/components/builder/leave-guard-dialog";
import { confirmLeave } from "@/lib/leave-guard";

const onLink = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());

function renderPage(active: boolean) {
  return render(
    <>
      <LeaveGuardDialog active={active} />
      <a href="/dashboard?x=1#top" onClick={onLink}>
        away
      </a>
      <a href="/dashboard" target="_blank" onClick={onLink}>
        new tab
      </a>
      <a href="/file.pdf" download onClick={onLink}>
        download
      </a>
      <a href="#section" onClick={onLink}>
        hash
      </a>
      <a href="?tab=customize" onClick={onLink}>
        tab
      </a>
    </>,
  );
}

function closesQuietly() {
  return window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
}

beforeEach(() => vi.clearAllMocks());

// Spec 0014, AC-8.
describe("LeaveGuardDialog", () => {
  it("does nothing with no open conflict", async () => {
    renderPage(false);
    await userEvent.click(screen.getByText("away"));
    expect(onLink).toHaveBeenCalledTimes(1);
    const proceed = vi.fn();
    confirmLeave(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(closesQuietly()).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks before a link to another path, and stays on Stay", async () => {
    renderPage(true);
    await userEvent.click(screen.getByText("away"));
    expect(onLink).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Stay" }));
    expect(push).not.toHaveBeenCalled();
    expect(closesQuietly()).toBe(false);
  });

  it("follows the link on Leave, with no second warning on the way out", async () => {
    renderPage(true);
    expect(closesQuietly()).toBe(false);
    await userEvent.click(screen.getByText("away"));
    await userEvent.click(await screen.findByRole("button", { name: "Leave" }));
    expect(push).toHaveBeenCalledExactlyOnceWith("/dashboard?x=1#top");
    expect(closesQuietly()).toBe(true);
  });

  it.each(["new tab", "download", "hash", "tab"])("lets a %s link through", async (name) => {
    renderPage(true);
    await userEvent.click(screen.getByText(name));
    expect(onLink).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lets a click with a modifier key open its own tab", () => {
    renderPage(true);
    fireEvent.click(screen.getByText("away"), { metaKey: true });
    expect(onLink).toHaveBeenCalledTimes(1);
  });

  it("asks before a confirmLeave control, and stops once it unmounts", async () => {
    const { unmount } = renderPage(true);
    const proceed = vi.fn();
    confirmLeave(proceed);
    expect(proceed).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Leave" }));
    expect(proceed).toHaveBeenCalledTimes(1);

    unmount();
    confirmLeave(proceed);
    expect(proceed).toHaveBeenCalledTimes(2);
  });

  it("asks again when leaving did not happen (create resume failed, say)", async () => {
    renderPage(true);
    confirmLeave(vi.fn());
    await userEvent.click(await screen.findByRole("button", { name: "Leave" }));
    expect(closesQuietly()).toBe(true);

    await userEvent.click(screen.getByText("away"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(closesQuietly()).toBe(false);
  });
});
