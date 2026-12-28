// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));

import { recordDeletedEntryAction } from "@/app/actions/resume";
import { ResumeIdProvider } from "@/lib/resume/resume-id-context";
import { useEntryList } from "@/lib/resume/use-entry-list";

type Entry = { id: string; name: string };
type Form = { items: Entry[] };

const seed: Entry[] = [
  { id: "a", name: "First" },
  { id: "b", name: "Second" },
];

function Harness({
  onValuesChange,
  customSectionId,
}: {
  onValuesChange?: (value: Entry[]) => void;
  customSectionId?: string;
}) {
  const { control, register } = useForm<Form>({ defaultValues: { items: seed } });
  const { fields, append, pendingIds, requestRemove, undo } = useEntryList({
    control,
    section: customSectionId ? "custom" : "skills",
    customSectionId,
    onValuesChange,
  });
  return (
    <div>
      {fields.map((field, index) =>
        pendingIds.has(field.id) ? (
          <button key={field.id} type="button" onClick={() => undo(field.id)}>
            undo {index}
          </button>
        ) : (
          <div key={field.id}>
            <input aria-label={`name ${index}`} {...register(`items.${index}.name`)} />
            <button type="button" onClick={() => requestRemove(field.id)}>
              remove {index}
            </button>
          </div>
        ),
      )}
      <button type="button" onClick={() => append({ id: "c", name: "Third" })}>
        add
      </button>
    </div>
  );
}

function renderHarness(props: Parameters<typeof Harness>[0]) {
  return render(
    <ResumeIdProvider resumeId="r1">
      <Harness {...props} />
    </ResumeIdProvider>,
  );
}

function click(name: string) {
  act(() => {
    screen.getByRole("button", { name }).click();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useEntryList", () => {
  it("pushes the live items up on mount and after each change", () => {
    const onValuesChange = vi.fn();
    renderHarness({ onValuesChange });
    expect(onValuesChange).toHaveBeenLastCalledWith(seed);

    click("add");
    expect(onValuesChange).toHaveBeenLastCalledWith([...seed, { id: "c", name: "Third" }]);
  });

  it("records a tombstone with the section once the undo window ends", () => {
    renderHarness({});
    click("remove 0");
    expect(screen.getByRole("button", { name: "undo 0" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(recordDeletedEntryAction).toHaveBeenCalledWith(
      "skills",
      { id: "a", name: "First" },
      undefined,
      "r1",
    );
    expect(screen.queryByLabelText("name 1")).not.toBeInTheDocument();
    expect(screen.getByLabelText("name 0")).toHaveValue("Second");
  });

  it("passes the custom section id to the tombstone", () => {
    renderHarness({ customSectionId: "cs1" });
    click("remove 1");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(recordDeletedEntryAction).toHaveBeenCalledWith(
      "custom",
      { id: "b", name: "Second" },
      "cs1",
      "r1",
    );
  });

  it("undo keeps the entry and records nothing", () => {
    renderHarness({});
    click("remove 0");
    click("undo 0");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(recordDeletedEntryAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText("name 0")).toHaveValue("First");
  });

  // Spec 0014, AC-4: collapsing the section, or loading newer content,
  // unmounts the form inside the undo window.
  it("records nothing when the form goes away before the undo window ends", () => {
    const { unmount } = renderHarness({});
    click("remove 0");
    unmount();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(recordDeletedEntryAction).not.toHaveBeenCalled();
  });
});
