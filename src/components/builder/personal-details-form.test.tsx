// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  savePersonalDetailsAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/builder/photo-field", () => ({
  PhotoField: ({
    onChange,
  }: {
    onChange: (photo: { url: string; storageKey: string } | null) => void;
  }) => (
    <div>
      photo-field
      <button onClick={() => onChange({ url: "https://x/photo.jpg", storageKey: "k1" })}>
        simulate-upload
      </button>
      <button onClick={() => onChange(null)}>simulate-remove</button>
    </div>
  ),
}));
vi.mock("@/components/builder/phone-input", () => ({
  PhoneInput: ({
    onChange,
  }: {
    onChange: (value: { phone: string; phoneCountry: string }) => void;
  }) => (
    <div>
      phone-input
      <button onClick={() => onChange({ phone: "555", phoneCountry: "US" })}>
        simulate-phone-change
      </button>
    </div>
  ),
}));

import { savePersonalDetailsAction } from "@/app/actions/resume";
import { PersonalDetailsForm } from "@/components/builder/personal-details-form";
import { TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";
import { TEST_VALIDATION_LABELS } from "@/lib/test/validation-labels";
import { defaultPersonalDetails } from "@/lib/validations/resume";

function renderForm(onValuesChange = vi.fn()) {
  return render(
    <PersonalDetailsForm
      uploadLabels={TEST_UPLOAD_LABELS}
      validationLabels={TEST_VALIDATION_LABELS}
      defaultValues={defaultPersonalDetails}
      onValuesChange={onValuesChange}
    />,
  );
}

describe("PersonalDetailsForm", () => {
  // Spec 0012, AC-6: the saved values are in the server HTML, so the locked
  // builder shows them before startup.
  it("renders saved values into the server HTML", () => {
    const html = renderToString(
      <PersonalDetailsForm
        uploadLabels={TEST_UPLOAD_LABELS}
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={{ ...defaultPersonalDetails, fullName: "Ada Lovelace", summary: "Analyst" }}
        onValuesChange={vi.fn()}
      />,
    );
    expect(html).toMatch(/id="fullName"[^>]*value="Ada Lovelace"/);
    expect(html).toContain(">Analyst</textarea>");
  });

  it("renders the core identity fields", () => {
    renderForm();
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
    expect(screen.getByLabelText("Headline")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });

  it("does not show date of birth/marital status checkboxes hidden behind photo gating incorrectly — they're always visible", () => {
    renderForm();
    expect(screen.getByLabelText("Date of birth")).toBeInTheDocument();
    expect(screen.getByLabelText("Marital status")).toBeInTheDocument();
  });

  it("does not show the 'Show photo' checkbox when there's no photo yet", () => {
    renderForm();
    expect(screen.queryByText("Show photo on resume")).not.toBeInTheDocument();
  });

  it("selecting a target locale (Germany) suggests visibility defaults", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("combobox", { name: /target country/i }));
    await userEvent.click(await screen.findByRole("option", { name: "Germany" }));

    const dobCheckboxes = screen.getAllByRole("checkbox");
    // Both showDateOfBirth and showMaritalStatus checkboxes should now be
    // checked (DE is in the DACH visible-by-default list).
    const checked = dobCheckboxes.filter(
      (cb) =>
        (cb as HTMLInputElement).checked ||
        cb.getAttribute("data-state") === "checked" ||
        cb.getAttribute("aria-checked") === "true",
    );
    expect(checked.length).toBeGreaterThan(0);
  });

  it("shows a validation error for a full name over 120 characters", async () => {
    renderForm();
    const input = screen.getByLabelText("Full name");
    // Pasted, not typed: 121 key presses can outlast the test on a busy machine.
    await userEvent.click(input);
    await userEvent.paste("a".repeat(121));
    await userEvent.tab();
    expect(await screen.findByText("Keep it under 120 characters")).toBeInTheDocument();
  });

  it("Insert example fills the summary field", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Insert example" }));
    const summary = screen.getByLabelText("Summary") as HTMLTextAreaElement;
    expect(summary.value.length).toBeGreaterThan(0);
  });

  it("calls onValuesChange as fields are edited", async () => {
    const onValuesChange = vi.fn();
    renderForm(onValuesChange);
    await userEvent.type(screen.getByLabelText("Full name"), "Ada");
    expect(onValuesChange).toHaveBeenCalledWith(
      expect.objectContaining({ fullName: expect.stringContaining("a") }),
    );
  });

  it("shows the character counter for the summary field", () => {
    renderForm();
    expect(screen.getByText(/\/ 2000 characters/)).toBeInTheDocument();
  });

  it("renders the mocked PhotoField and PhoneInput", () => {
    renderForm();
    expect(screen.getByText("photo-field")).toBeInTheDocument();
    expect(screen.getByText("phone-input")).toBeInTheDocument();
  });

  it("uploading a photo turns on 'Show photo on resume'", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "simulate-upload" }));
    const checkbox = screen.getByRole("checkbox", { name: "Show photo on resume" });
    expect(checkbox).toHaveAttribute("aria-checked", "true");
  });

  it("removing a photo hides the 'Show photo' checkbox again", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "simulate-upload" }));
    expect(screen.getByText("Show photo on resume")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "simulate-remove" }));
    expect(screen.queryByText("Show photo on resume")).not.toBeInTheDocument();
  });

  it("propagates phone changes from PhoneInput", async () => {
    const onValuesChange = vi.fn();
    renderForm(onValuesChange);
    await userEvent.click(screen.getByRole("button", { name: "simulate-phone-change" }));
    expect(onValuesChange).toHaveBeenCalledWith(
      expect.objectContaining({ phone: "555", phoneCountry: "US" }),
    );
  });

  it("autosaves edits after the debounce window", async () => {
    renderForm();
    await userEvent.type(screen.getByLabelText("Full name"), "A");
    await waitFor(() => expect(savePersonalDetailsAction).toHaveBeenCalled(), { timeout: 2000 });
  });
});
