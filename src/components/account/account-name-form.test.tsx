// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/auth", () => ({ updateNameAction: vi.fn() }));

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { updateNameAction } from "@/app/actions/auth";
import { AccountNameForm } from "@/components/account/account-name-form";

const labels = { nameLabel: "Name", save: "Save", saving: "Saving…", saved: "Saved." };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("AccountNameForm", () => {
  it("Save is disabled until the name actually changes", async () => {
    render(<AccountNameForm initialName="Ada" labels={labels} />);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Name"), " Lovelace");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("saves the new name and shows a confirmation", async () => {
    vi.mocked(updateNameAction).mockResolvedValue(undefined);
    render(<AccountNameForm initialName="Ada" labels={labels} />);

    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Ada Lovelace");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(updateNameAction).toHaveBeenCalledWith({ name: "Ada Lovelace" });
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    // The header reads the name from the server-rendered session — this
    // is what makes it pick up the change without a manual page reload.
    expect(refresh).toHaveBeenCalled();
  });

  it("shows a server error and no confirmation on failure", async () => {
    vi.mocked(updateNameAction).mockResolvedValue({ error: "Enter a valid name." });
    render(<AccountNameForm initialName="Ada" labels={labels} />);

    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "A");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid name.");
    expect(screen.queryByText("Saved.")).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("hides the saved confirmation again once the field is edited further", async () => {
    vi.mocked(updateNameAction).mockResolvedValue(undefined);
    render(<AccountNameForm initialName="Ada" labels={labels} />);

    await userEvent.type(screen.getByLabelText("Name"), " Lovelace");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved.")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Name"), "!");
    expect(screen.queryByText("Saved.")).not.toBeInTheDocument();
  });
});
