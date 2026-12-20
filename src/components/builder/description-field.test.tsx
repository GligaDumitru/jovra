// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The editor chunk is controlled per test: a fresh module graph each time,
// since next/dynamic (React.lazy) keeps whatever its loader first returned.
let resolveLoad: (module: unknown) => void;
let rejectLoad: (error: Error) => void;

// The build gives the app directory the App Router `next/dynamic`, which
// throws a failed load to the nearest error boundary. Plain Node resolves
// the Pages Router one, which swallows it, so load the real one here.
vi.mock("next/dynamic", async () => ({
  default: (await import("next/dist/shared/lib/app-dynamic")).default,
}));

vi.mock("@/components/builder/load-description-editor", () => ({
  loadDescriptionEditor: () =>
    new Promise((resolve, reject) => {
      resolveLoad = resolve;
      rejectLoad = reject;
    }),
}));

async function renderField(defaultValue: string) {
  const { DescriptionField } = await import("./description-field");
  return render(
    <DescriptionField
      id="employment-0-description"
      label="Description"
      defaultValue={defaultValue}
      onChange={vi.fn()}
      loadFailedLabel="Couldn't load the editor. Reload the page to edit this description."
    />,
  );
}

function FakeEditor({ id, defaultValue }: { id?: string; defaultValue: string }) {
  return <div id={id} contentEditable suppressContentEditableWarning data-testid="live" />;
}

describe("DescriptionField (spec 0010, AC-4, AC-5)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("shows a read only stand in with the editor's id and label while the chunk loads", async () => {
    const { container } = await renderField('<p>Led <a href="https://x.test">it</a></p>');

    const standIn = screen.getByRole("textbox", { name: "Description" });
    expect(standIn).toHaveAttribute("id", "employment-0-description");
    expect(standIn).toHaveAttribute("aria-readonly", "true");
    expect(standIn).not.toHaveAttribute("contenteditable");
    expect(standIn).toHaveTextContent("Led it");
    expect(container.querySelectorAll("button:disabled")).toHaveLength(9);
  });

  it("cleans the stored HTML it shows", async () => {
    await renderField('<p>Safe</p><img src="x" onerror="alert(1)"><script>alert(2)</script>');

    const standIn = screen.getByRole("textbox", { name: "Description" });
    expect(standIn.querySelector("script")).toBeNull();
    expect(standIn.querySelector("[onerror]")).toBeNull();
    expect(standIn).toHaveTextContent("Safe");
  });

  it("shows one skeleton line for an empty description", async () => {
    await renderField("");

    const standIn = screen.getByRole("textbox", { name: "Description" });
    expect(standIn).toHaveTextContent("");
    expect(standIn.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it("swaps in the live editor with the same props once the chunk arrives", async () => {
    await renderField("<p>Text</p>");
    resolveLoad({ DescriptionEditor: FakeEditor });

    expect(await screen.findByTestId("live")).toHaveAttribute("id", "employment-0-description");
    expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
  });

  it("keeps the stand in and adds the note when the chunk fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await renderField("<p>Text</p>");
    rejectLoad(new Error("chunk failed"));

    expect(
      await screen.findByText(
        "Couldn't load the editor. Reload the page to edit this description.",
      ),
    ).toBeInTheDocument();
    const standIn = screen.getByRole("textbox", { name: "Description" });
    expect(standIn).toHaveTextContent("Text");
    expect(standIn).not.toHaveAttribute("contenteditable");
  });
});
