// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({ createResumeAction: vi.fn() }));
vi.mock("@/app/actions/resume-import", () => ({ importResumeAction: vi.fn() }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { createResumeAction } from "@/app/actions/resume";
import { HomeSignedInCta } from "@/components/marketing/home-signed-in-cta";
import { TEST_IMPORT_LABELS, TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("HomeSignedInCta", () => {
  it("creates a resume and redirects straight into its builder route, no wizard", async () => {
    vi.mocked(createResumeAction).mockResolvedValue({ id: "r1" });
    render(<HomeSignedInCta uploadLabels={TEST_UPLOAD_LABELS} importLabels={TEST_IMPORT_LABELS} />);

    await userEvent.click(screen.getByRole("button", { name: "Create my resume" }));

    expect(createResumeAction).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/builder/r1");
  });

  it("shows the server error and doesn't navigate when creation fails", async () => {
    vi.mocked(createResumeAction).mockResolvedValue({ error: "Something went wrong." });
    render(<HomeSignedInCta uploadLabels={TEST_UPLOAD_LABELS} importLabels={TEST_IMPORT_LABELS} />);

    await userEvent.click(screen.getByRole("button", { name: "Create my resume" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
    expect(push).not.toHaveBeenCalled();
  });

  it("opens the (signed-in) import dialog on Upload my CV, not the anonymous email-collecting one", async () => {
    render(<HomeSignedInCta uploadLabels={TEST_UPLOAD_LABELS} importLabels={TEST_IMPORT_LABELS} />);

    await userEvent.click(screen.getByRole("button", { name: "Upload my CV" }));

    // ImportResumeDialog's own copy — confirms it's this dialog, not
    // UploadCvDialog's email-collecting one.
    expect(await screen.findByText("Import resume")).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
  });
});
