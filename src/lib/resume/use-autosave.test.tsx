// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { Activity, StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn(), close: vi.fn() } }));

import { toast } from "@/components/ui/toast";
import type { AutosaveResult } from "@/lib/resume/autosaver";
import { settlePageSaves } from "@/lib/resume/page-saves";
import { useAutosave } from "@/lib/resume/use-autosave";
import type { SkillEntryInput } from "@/lib/validations/resume";

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms = 800) => act(() => vi.advanceTimersByTimeAsync(ms));

// The last toast shown under an id.
function toastFor(id: string) {
  return vi
    .mocked(toast.add)
    .mock.calls.map(([options]) => options)
    .findLast((options) => options.id === id);
}

describe("useAutosave on a setting", () => {
  function setup(save = vi.fn().mockResolvedValue({}), initial = "initial") {
    const hook = renderHook(({ value }) => useAutosave(value, save), {
      initialProps: { value: initial },
    });
    return { save, ...hook, type: (value: string) => hook.rerender({ value }) };
  }

  it("does not save on the initial render (that's hydration, not an edit)", async () => {
    const { save } = setup();
    await wait(2000);
    expect(save).not.toHaveBeenCalled();
    expect(toast.add).not.toHaveBeenCalled();
  });

  it("debounces rapid edits into a single save call", async () => {
    const { save, type } = setup();
    type("edit 1");
    await wait(400);
    type("edit 2");
    await wait(400);
    type("edit 3");
    await wait();
    expect(save).toHaveBeenCalledExactlyOnceWith("edit 3", 0);
  });

  // A reload right after a click must not drop it with its timer.
  it("sends a single click choice at once, one save at a time", async () => {
    let finish = (_result: AutosaveResult<string>) => {};
    const save = vi.fn(() => new Promise<AutosaveResult<string>>((resolve) => (finish = resolve)));
    const { rerender } = renderHook(({ value }) => useAutosave(value, save, { sendNow: true }), {
      initialProps: { value: "initial" },
    });
    expect(save).not.toHaveBeenCalled();
    rerender({ value: "first" });
    expect(save).toHaveBeenCalledExactlyOnceWith("first", 0);
    rerender({ value: "second" });
    rerender({ value: "third" });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => finish({}));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith("third", 0);
    await act(async () => finish({}));
    expect(save).toHaveBeenCalledTimes(2);
    expect(toastFor("autosave")).toMatchObject({ type: "success" });
  });

  it("shows saving at once, then a success toast that dismisses itself", async () => {
    const { type } = setup();
    type("edited");
    expect(toastFor("autosave")).toMatchObject({ type: "loading", title: "SAVING…" });
    await wait();
    expect(toastFor("autosave")).toMatchObject({ type: "success", title: "SAVED", timeout: 1500 });
  });

  it("shows the action's own message in an error toast that stays", async () => {
    const error = "This text is too long. Keep it under 20,000 characters.";
    const { type } = setup(vi.fn().mockResolvedValue({ error }));
    type("edited");
    await wait();
    expect(toastFor("autosave")).toMatchObject({
      type: "error",
      title: "COULDN'T SAVE",
      description: error,
      timeout: 0,
    });
  });

  // AC-7 (a)
  it("sends a waiting edit when the page is left", async () => {
    const { save, type, unmount } = setup();
    type("edited");
    unmount();
    await wait(0);
    expect(save).toHaveBeenCalledExactlyOnceWith("edited", 0);
  });

  // AC-7 (b)
  it("saves the text the page loaded with after a different one was saved", async () => {
    const { save, type } = setup();
    type("edited");
    await wait();
    type("initial");
    await wait();
    expect(save.mock.calls.map(([value]) => value)).toEqual(["edited", "initial"]);
  });

  // AC-7 (c)
  it("shows a failure when the save throws, and the next edit tries again", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({});
    const { type } = setup(save);
    type("edited");
    await wait();
    expect(toastFor("autosave")).toMatchObject({ type: "error", title: "COULDN'T SAVE" });

    // Even the loaded text: what is stored is not known after a throw.
    type("initial");
    await wait();
    expect(save).toHaveBeenCalledTimes(2);
    expect(toastFor("autosave")).toMatchObject({ type: "success" });
  });

  it("clears the failure when the text goes back to what is stored", async () => {
    const { save, type } = setup(vi.fn().mockResolvedValue({ error: "no" }));
    type("edited");
    await wait();
    type("initial");
    await wait();
    expect(save).toHaveBeenCalledTimes(1);
    expect(toastFor("autosave")).toMatchObject({ type: "success" });
  });

  it("saves nothing under StrictMode's double effects", async () => {
    const save = vi.fn().mockResolvedValue({});
    renderHook(() => useAutosave("initial", save), { wrapper: StrictMode });
    await wait(2000);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("useAutosave on a checked section", () => {
  const skills = (...names: string[]): SkillEntryInput[] =>
    names.map((name) => ({ id: name.trim(), name, level: null }));
  type Result = AutosaveResult<SkillEntryInput[]>;
  const refused = (version: number, ...names: string[]): Result => ({
    error: "refused",
    conflict: { version, value: skills(...names) },
  });

  // Saves answer only when the test says so.
  function setup(version = 3) {
    const answers: { resolve: (result: Result) => void; reject: (error: Error) => void }[] = [];
    const save = vi.fn<(value: SkillEntryInput[], version: number) => Promise<Result>>(
      () => new Promise((resolve, reject) => answers.push({ resolve, reject })),
    );
    const onLoad = vi.fn();
    const hook = renderHook(
      ({ value, version }) => useAutosave(value, save, { section: "skills", version, onLoad }),
      { initialProps: { value: skills("a"), version } },
    );
    return {
      save,
      onLoad,
      ...hook,
      type: (...names: string[]) => hook.rerender({ value: skills(...names), version }),
      // What each call sent, as [names, version].
      sent: () =>
        save.mock.calls.map(([value, sentVersion]) => [
          value.map(({ name }) => name).join(),
          sentVersion,
        ]),
      answer: (result: Result) => act(async () => answers.shift()!.resolve(result)),
      drop: () => act(async () => answers.shift()!.reject(new Error("offline"))),
    };
  }

  it("sends the loaded version, then the one each save returns", async () => {
    const t = setup();
    t.type("a", "b");
    await wait();
    await t.answer({ version: 4 });
    t.type("a", "b", "c");
    await wait();
    expect(t.sent()).toEqual([
      ["a,b", 3],
      ["a,b,c", 4],
    ]);
  });

  it("ignores a newer version in later props, so an old tab is still refused", async () => {
    const t = setup();
    t.rerender({ value: skills("a", "b"), version: 9 });
    await wait();
    expect(t.sent()).toEqual([["a,b", 3]]);
  });

  // AC-6
  it("runs one save at a time and sends the latest value when it ends", async () => {
    const t = setup();
    t.type("b");
    await wait();
    t.type("c");
    await wait();
    t.type("d");
    await wait();
    expect(t.sent()).toEqual([["b", 3]]);
    await t.answer({ version: 4 });
    expect(t.sent()).toEqual([
      ["b", 3],
      ["d", 4],
    ]);
    await t.answer({ version: 5 });
    expect(t.save).toHaveBeenCalledTimes(2);
  });

  // AC-7 (d): the server trims, so opening a form on stored text is no edit.
  it("saves nothing when only the form of the value changed", async () => {
    const t = setup();
    t.rerender({ value: [{ id: "a", name: " a ", level: null }], version: 3 });
    await wait(2000);
    expect(t.save).not.toHaveBeenCalled();
  });

  // AC-3
  it("opens a conflict, with a toast of its own that names the section", async () => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.answer(refused(7, "theirs"));

    expect(t.result.current.conflict).toEqual({ version: 7, value: skills("theirs") });
    expect(toast.close).toHaveBeenCalledWith("autosave");
    expect(toastFor("conflict-skills")).toMatchObject({
      type: "warning",
      title: "NOT SAVED: Skills",
      timeout: 0,
    });
  });

  it("keeps typing during a conflict and sends none of it", async () => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.answer(refused(7, "theirs"));
    t.type("mine", "more");
    await wait(2000);
    expect(t.save).toHaveBeenCalledTimes(1);
  });

  // AC-4
  it("loads the newer content, saves nothing, and saves the next edit over it", async () => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.answer(refused(7, "theirs"));
    act(() => t.result.current.loadNewer());

    expect(t.onLoad).toHaveBeenCalledExactlyOnceWith(skills("theirs"));
    expect(t.result.current.conflict).toBeNull();
    expect(toast.close).toHaveBeenCalledWith("conflict-skills");
    t.type("theirs");
    await wait(2000);
    expect(t.save).toHaveBeenCalledTimes(1);

    t.type("theirs", "b");
    await wait();
    expect(t.sent().at(-1)).toEqual(["theirs,b", 7]);
  });

  // AC-8: with cacheComponents a page left through a link is hidden, not gone.
  it("takes the conflict toast off when the page is left", async () => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.answer(refused(7, "theirs"));
    t.unmount();
    expect(toast.close).toHaveBeenLastCalledWith("conflict-skills");
  });

  // The router keeps a left page hidden instead of unmounting it.
  it("still holds the conflict, and shows its toast again, when the person comes back", async () => {
    let mode: "visible" | "hidden" = "visible";
    const save = vi.fn(async () => refused(7, "theirs"));
    const { result, rerender } = renderHook(
      ({ value }) =>
        useAutosave(value, save, { section: "skills", version: 3, onLoad: () => undefined }),
      {
        initialProps: { value: skills("a") },
        wrapper: ({ children }: { children: ReactNode }) => (
          <Activity mode={mode}>{children}</Activity>
        ),
      },
    );
    rerender({ value: skills("mine") });
    await wait();
    expect(result.current.conflict).toMatchObject({ version: 7 });

    mode = "hidden";
    rerender({ value: skills("mine") });
    expect(toast.close).toHaveBeenLastCalledWith("conflict-skills");
    vi.mocked(toast.add).mockClear();

    mode = "visible";
    rerender({ value: skills("mine") });
    expect(toastFor("conflict-skills")).toMatchObject({ title: "NOT SAVED: Skills" });
    expect(result.current.conflict).toMatchObject({ version: 7 });
    expect(save).toHaveBeenCalledTimes(1);
  });

  // AC-5
  it("keeps mine: sends what the section holds now over the banner's version", async () => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.answer(refused(7, "theirs"));
    t.type("mine", "more");
    act(() => void t.result.current.keepMine());

    expect(t.sent().at(-1)).toEqual(["mine,more", 7]);
    expect(t.result.current).toMatchObject({ resolving: true });
    await t.answer({ version: 8 });
    expect(t.result.current).toMatchObject({ conflict: null, resolving: false });
    expect(toastFor("autosave")).toMatchObject({ type: "success" });
  });

  it("asks again when the section changed once more before keep mine", async () => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.answer(refused(7, "theirs"));
    act(() => void t.result.current.keepMine());
    await t.answer(refused(8, "theirs", "again"));

    expect(t.result.current).toMatchObject({
      conflict: { version: 8 },
      changedAgain: true,
      resolving: false,
    });
    act(() => void t.result.current.keepMine());
    expect(t.sent().at(-1)).toEqual(["mine", 8]);
  });

  it.each([
    ["an error", (t: ReturnType<typeof setup>) => t.answer({ error: "too many" })],
    ["no network", (t: ReturnType<typeof setup>) => t.drop()],
  ])("keeps the banner when keep mine fails with %s", async (_name, fail) => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.answer(refused(7, "theirs"));
    act(() => void t.result.current.keepMine());
    await fail(t);

    expect(t.result.current).toMatchObject({ conflict: { version: 7 }, resolving: false });
    expect(toastFor("autosave")).toMatchObject({ type: "error" });
    act(() => void t.result.current.keepMine());
    await t.answer({ version: 8 });
    expect(t.result.current.conflict).toBeNull();
  });

  it("takes no second answer while keep mine runs", async () => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.answer(refused(7, "theirs"));
    act(() => void t.result.current.keepMine());
    act(() => {
      void t.result.current.keepMine();
      t.result.current.loadNewer();
    });

    expect(t.onLoad).not.toHaveBeenCalled();
    await t.answer({ version: 8 });
    expect(t.sent()).toEqual([
      ["mine", 3],
      ["mine", 7],
    ]);
    expect(t.result.current.conflict).toBeNull();
  });

  // A keep mine whose answer was lost may have landed, so what is stored is
  // not known when load newer is pressed.
  describe("load newer after a keep mine with a lost response", () => {
    async function setupLost() {
      const t = setup();
      t.onLoad.mockImplementation((value: SkillEntryInput[]) => t.rerender({ value, version: 3 }));
      t.type("mine");
      await wait();
      await t.answer(refused(7, "theirs"));
      act(() => void t.result.current.keepMine());
      await t.drop();
      act(() => t.result.current.loadNewer());
      expectWaiting(t);
      expect(t.sent().at(-1)).toEqual(["theirs", 7]);
      return t;
    }

    // The banner stays, both buttons off, and the form keeps its own text.
    function expectWaiting(t: ReturnType<typeof setup>) {
      expect(t.onLoad).not.toHaveBeenCalled();
      expect(t.result.current).toMatchObject({ conflict: { version: 7 }, resolving: true });
    }

    function expectLoaded(t: ReturnType<typeof setup>) {
      expect(t.onLoad).toHaveBeenCalledExactlyOnceWith(skills("theirs"));
      expect(t.result.current).toMatchObject({ conflict: null, resolving: false });
      expect(toastFor("autosave")).toMatchObject({ type: "success" });
    }

    it("replaces the lost save when it had landed, and saves the next edit over that", async () => {
      const t = await setupLost();
      await t.answer(refused(8, "mine"));
      expectWaiting(t);
      expect(t.sent().at(-1)).toEqual(["theirs", 8]);
      await t.answer({ version: 9 });
      expectLoaded(t);
      t.type("theirs", "next");
      await wait();
      expect(t.sent().at(-1)).toEqual(["theirs,next", 9]);
    });

    it("carries on when it had not landed", async () => {
      const t = await setupLost();
      await t.answer({ version: 8 });
      expectLoaded(t);
      await wait();
      expect(t.sent()).toHaveLength(3);
    });

    it("asks again when someone else saved in between", async () => {
      const t = await setupLost();
      await t.answer(refused(9, "third"));
      expect(t.onLoad).not.toHaveBeenCalled();
      expect(t.result.current).toMatchObject({
        conflict: { version: 9, value: skills("third") },
        changedAgain: true,
        resolving: false,
      });
      // The refusal settled the lost save, so this one only loads.
      act(() => t.result.current.loadNewer());
      expect(t.onLoad).toHaveBeenCalledExactlyOnceWith(skills("third"));
      expect(t.sent()).toHaveLength(3);
    });

    it.each([
      ["an error", (t: ReturnType<typeof setup>) => t.answer({ error: "too many" })],
      ["no network", (t: ReturnType<typeof setup>) => t.drop()],
    ])("keeps the banner and the form when its save fails with %s", async (_name, fail) => {
      const t = await setupLost();
      await fail(t);
      expect(t.onLoad).not.toHaveBeenCalled();
      expect(t.result.current).toMatchObject({ conflict: { version: 7 }, resolving: false });
      expect(toastFor("autosave")).toMatchObject({ type: "error" });

      act(() => t.result.current.loadNewer());
      expect(t.sent().at(-1)).toEqual(["theirs", 7]);
      await t.answer({ version: 8 });
      expectLoaded(t);
    });

    // The lost save landed, was recognized, and then the second send failed.
    it("still replaces the lost save when only the second send fails", async () => {
      const t = await setupLost();
      await t.answer(refused(8, "mine"));
      await t.answer({ error: "too many" });
      expect(t.onLoad).not.toHaveBeenCalled();

      t.type("mine", "typed since");
      act(() => t.result.current.loadNewer());
      await t.answer(refused(8, "mine"));
      expect(t.sent().at(-1)).toEqual(["theirs", 8]);
      await t.answer({ version: 9 });
      expectLoaded(t);
    });

    it("keep mine works after a load newer whose response was lost too", async () => {
      const t = await setupLost();
      await t.drop();
      act(() => void t.result.current.keepMine());
      expect(t.sent().at(-1)).toEqual(["mine", 7]);
      await t.answer(refused(8, "theirs"));
      expect(t.sent().at(-1)).toEqual(["mine", 8]);
      await t.answer({ version: 9 });
      expect(t.result.current.conflict).toBeNull();
      expect(t.onLoad).not.toHaveBeenCalled();
    });
  });

  it("load newer sends nothing when the lost save came before the refusal", async () => {
    const t = setup();
    t.type("b");
    await wait();
    await t.drop();
    t.type("c");
    await wait();
    await t.answer(refused(7, "theirs"));
    act(() => t.result.current.loadNewer());
    t.type("theirs");
    await wait();
    expect(t.save).toHaveBeenCalledTimes(2);
  });

  // AC-6
  it("recognizes its own save after a lost response, with more typing since", async () => {
    const t = setup();
    t.type("b");
    await wait();
    await t.drop();
    t.type("c");
    await wait();
    // The lost save had landed as version 4.
    await t.answer(refused(4, "b"));

    expect(t.result.current.conflict).toBeNull();
    expect(t.sent()).toEqual([
      ["b", 3],
      ["c", 3],
      ["c", 4],
    ]);
  });

  it("counts a refusal that holds the same content as saved", async () => {
    const t = setup();
    t.type("same");
    await wait();
    await t.answer(refused(4, "same"));
    expect(t.result.current.conflict).toBeNull();
    expect(t.save).toHaveBeenCalledTimes(1);
    expect(toastFor("autosave")).toMatchObject({ type: "success" });
  });

  it("still sends an edit made while the failing save was in flight", async () => {
    const t = setup();
    t.type("b");
    await wait();
    t.type("c");
    await wait();
    await t.drop();
    expect(t.sent()).toEqual([
      ["b", 3],
      ["c", 3],
    ]);
  });

  // AC-9
  it("settlePageSaves sends a waiting edit, waits, and names the open conflict", async () => {
    const t = setup();
    t.type("mine");
    let settled: Awaited<ReturnType<typeof settlePageSaves>> | undefined;
    await act(async () => {
      void settlePageSaves(["links", "skills"]).then((blocked) => (settled = blocked));
    });
    expect(t.save).toHaveBeenCalledTimes(1);
    expect(settled).toBeUndefined();
    await t.answer(refused(7, "theirs"));
    expect(settled).toEqual({ reason: "conflict", section: "skills" });

    t.unmount();
    expect(await settlePageSaves(["links", "skills"])).toBeNull();
  });

  it("settlePageSaves tries a failed save once more, and says when it is still unsaved", async () => {
    const t = setup();
    t.type("mine");
    await wait();
    await t.drop();

    let first: unknown;
    await act(async () => {
      void settlePageSaves(["skills"]).then((blocked) => (first = blocked));
    });
    await t.answer({ error: "too many" });
    expect(first).toEqual({ reason: "failed" });
    expect(t.save).toHaveBeenCalledTimes(2);

    let second: unknown;
    await act(async () => {
      void settlePageSaves(["skills"]).then((blocked) => (second = blocked));
    });
    await t.answer({ version: 4 });
    expect(second).toBeNull();
    expect(t.sent()).toEqual([
      ["mine", 3],
      ["mine", 3],
      ["mine", 3],
    ]);
  });
});
