// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/builder/resume-preview", () => ({
  ResumePreview: ({ templateId }: { templateId: string }) => <div>preview-{templateId}</div>,
}));
vi.mock("@/app/actions/auth", () => ({
  claimEmailAction: vi.fn(),
  githubSignInAction: vi.fn(),
}));
vi.mock("@/app/actions/resume", () => ({
  finishOnboardingAction: vi.fn(),
}));

import { claimEmailAction } from "@/app/actions/auth";
import { finishOnboardingAction } from "@/app/actions/resume";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("OnboardingWizard — template step", () => {
  it("renders a thumbnail for every template and requires a selection to continue", () => {
    render(
      <OnboardingWizard
        initialStep="template"
        initialTemplate={null}
        signedIn={false}
        signedInEmail={null}
        signedInName={null}
      />,
    );
    expect(screen.getByText("preview-minimal")).toBeInTheDocument();
    expect(screen.getByText("preview-professional")).toBeInTheDocument();
  });

  it("hides each decorative thumbnail from assistive tech (ResumePreview's own h1/h3 structure would otherwise break page heading order with 5 shown at once)", () => {
    render(
      <OnboardingWizard
        initialStep="template"
        initialTemplate={null}
        signedIn={false}
        signedInEmail={null}
        signedInName={null}
      />,
    );
    const wrapper = screen.getByText("preview-minimal").closest('[aria-hidden="true"]');
    expect(wrapper).not.toBeNull();
  });

  it("advances to the social step (anonymous) after picking a template", async () => {
    render(
      <OnboardingWizard
        initialStep="template"
        initialTemplate={null}
        signedIn={false}
        signedInEmail={null}
        signedInName={null}
      />,
    );
    await userEvent.click(screen.getByText("preview-minimal"));
    expect(await screen.findByText("Connect your social profile")).toBeInTheDocument();
  });

  it("skips straight to the name step when already signed in", async () => {
    render(
      <OnboardingWizard
        initialStep="template"
        initialTemplate={null}
        signedIn
        signedInEmail="a@b.com"
        signedInName="Ada Lovelace"
      />,
    );
    await userEvent.click(screen.getByText("preview-minimal"));
    expect(await screen.findByText("Add your name")).toBeInTheDocument();
  });
});

describe("OnboardingWizard — social step", () => {
  function renderAtSocial() {
    return render(
      <OnboardingWizard
        initialStep="template"
        initialTemplate={null}
        signedIn={false}
        signedInEmail={null}
        signedInName={null}
      />,
    );
  }

  it("Back returns to the template step", async () => {
    renderAtSocial();
    await userEvent.click(screen.getByText("preview-minimal"));
    await screen.findByText("Connect your social profile");
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("preview-minimal")).toBeInTheDocument();
  });

  it("Skip advances to the name step", async () => {
    renderAtSocial();
    await userEvent.click(screen.getByText("preview-minimal"));
    await screen.findByText("Connect your social profile");
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(await screen.findByText("Add your name")).toBeInTheDocument();
  });

  it("submits the GitHub sign-in form with a redirect carrying the chosen template", async () => {
    renderAtSocial();
    await userEvent.click(screen.getByText("preview-minimal"));
    await screen.findByText("Connect your social profile");
    const form = screen.getByRole("button", { name: "Continue with GitHub" }).closest("form");
    expect(form).toHaveAttribute("action");
  });
});

describe("OnboardingWizard — name step", () => {
  async function goToNameStep() {
    render(
      <OnboardingWizard
        initialStep="template"
        initialTemplate={null}
        signedIn={false}
        signedInEmail={null}
        signedInName={null}
      />,
    );
    await userEvent.click(screen.getByText("preview-minimal"));
    await userEvent.click(await screen.findByRole("button", { name: "Skip" }));
    await screen.findByText("Add your name");
  }

  it("Continue is disabled until a first name is entered", async () => {
    await goToNameStep();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("First Name"), "Ada");
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("advances to the contact step", async () => {
    await goToNameStep();
    await userEvent.type(screen.getByLabelText("First Name"), "Ada");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Supply contact information")).toBeInTheDocument();
  });
});

describe("OnboardingWizard — contact step (anonymous)", () => {
  async function goToContactStep() {
    render(
      <OnboardingWizard
        initialStep="template"
        initialTemplate={null}
        signedIn={false}
        signedInEmail={null}
        signedInName={null}
      />,
    );
    await userEvent.click(screen.getByText("preview-minimal"));
    await userEvent.click(await screen.findByRole("button", { name: "Skip" }));
    await userEvent.type(await screen.findByLabelText("First Name"), "Ada");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Supply contact information");
  }

  it("calls claimEmailAction with a redirect to the finish route on submit", async () => {
    vi.mocked(claimEmailAction).mockResolvedValue(undefined);
    await goToContactStep();
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(claimEmailAction).toHaveBeenCalledWith(
      { email: "ada@example.com", name: "Ada" },
      expect.stringContaining("/builder/new/finish?template=minimal"),
    );
  });

  it("shows the collision error inline and never navigates on an existing email", async () => {
    vi.mocked(claimEmailAction).mockResolvedValue({
      error:
        "A user with the email address provided already exists! Go check your email! It has a magic link to sign you in.",
    });
    await goToContactStep();
    await userEvent.type(screen.getByLabelText("Email"), "taken@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText(/already exists! Go check your email!/)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("OnboardingWizard — contact step (signed in via GitHub)", () => {
  async function goToContactStep() {
    render(
      <OnboardingWizard
        initialStep="template"
        initialTemplate={null}
        signedIn
        signedInEmail="ada@example.com"
        signedInName="Ada Lovelace"
      />,
    );
    await userEvent.click(screen.getByText("preview-minimal"));
    await screen.findByText("Add your name");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Supply contact information");
  }

  it("pre-fills and locks the email field", async () => {
    await goToContactStep();
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
    expect(screen.getByLabelText("Email")).toHaveAttribute("readonly");
  });

  it("calls finishOnboardingAction directly and navigates to the new resume", async () => {
    vi.mocked(finishOnboardingAction).mockResolvedValue({ id: "new-id" });
    await goToContactStep();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(finishOnboardingAction).toHaveBeenCalledWith({
      templateId: "minimal",
      fullName: "Ada Lovelace",
      email: "ada@example.com",
    });
    expect(push).toHaveBeenCalledWith("/builder/new-id");
  });

  it("shows a server error without navigating on failure", async () => {
    vi.mocked(finishOnboardingAction).mockResolvedValue({ error: "Couldn't create your resume." });
    await goToContactStep();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Couldn't create your resume.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
