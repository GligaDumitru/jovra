"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { claimEmailAction, githubSignInAction } from "@/app/actions/auth";
import { finishOnboardingAction } from "@/app/actions/resume";
import { ResumePreview } from "@/components/builder/resume-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSampleDocumentText, useUiText } from "@/lib/i18n/ui-text-context";
import {
  TEMPLATE_FILTERS,
  TEMPLATE_METADATA,
  matchesFilter,
  type TemplateFilter,
} from "@/lib/resume/template-metadata";
import { cn } from "@/lib/utils";
import { TEMPLATE_IDS, type TemplateId } from "@/lib/validations/resume";

// Same illustrative thumbnail data template-picker.tsx uses — this step is
// a bigger-card variant of the same picker, not a separate implementation.
const SAMPLE_DATA = {
  personalDetails: {
    fullName: "Jordan Rivera",
    headline: "Product Designer",
    email: "jordan@example.com",
    phone: "",
    phoneCountry: "",
    location: "Remote",
    summary: "",
    locale: "" as const,
    dateOfBirth: "",
    showDateOfBirth: false,
    maritalStatus: "",
    showMaritalStatus: false,
    nationality: "",
    photo: null,
    showPhoto: false,
  },
  links: [],
  employment: [
    {
      id: "sample-1",
      company: "Acme Co",
      title: "Designer",
      location: "",
      startDate: "2022",
      endDate: "",
      current: true,
      description: "",
    },
  ],
  education: [],
  skills: [{ id: "sample-1", name: "Figma", level: null }],
  languages: [],
  customSections: [],
  sectionOrder: ["employment", "education", "skills", "languages"],
};

type Step = "template" | "social" | "name" | "contact";

export function OnboardingWizard({
  initialStep,
  initialTemplate,
  signedIn,
  signedInEmail,
  signedInName,
}: {
  initialStep: Step;
  initialTemplate: TemplateId | null;
  signedIn: boolean;
  signedInEmail: string | null;
  signedInName: string | null;
}) {
  const [step, setStep] = useState<Step>(initialStep);
  const [templateId, setTemplateId] = useState<TemplateId | null>(initialTemplate);
  const [firstName, setFirstName] = useState(signedInName?.split(" ")[0] ?? "");
  const [lastName, setLastName] = useState(signedInName?.split(" ").slice(1).join(" ") ?? "");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 py-10">
      {step === "template" && (
        <TemplateStep
          value={templateId}
          onSelect={(id) => {
            setTemplateId(id);
            setStep(signedIn ? "name" : "social");
          }}
        />
      )}
      {step === "social" && templateId && (
        <SocialStep
          templateId={templateId}
          onBack={() => setStep("template")}
          onSkip={() => setStep("name")}
        />
      )}
      {step === "name" && (
        <NameStep
          firstName={firstName}
          lastName={lastName}
          onFirstNameChange={setFirstName}
          onLastNameChange={setLastName}
          onBack={() => setStep(signedIn ? "template" : "social")}
          onContinue={() => setStep("contact")}
        />
      )}
      {step === "contact" && templateId && (
        <ContactStep
          templateId={templateId}
          fullName={[firstName, lastName].filter(Boolean).join(" ")}
          signedIn={signedIn}
          signedInEmail={signedInEmail}
          onBack={() => setStep("name")}
        />
      )}
    </main>
  );
}

function TemplateStep({
  value,
  onSelect,
}: {
  value: TemplateId | null;
  onSelect: (id: TemplateId) => void;
}) {
  const tt = useUiText("Templates");
  const sample = useSampleDocumentText();
  const [filter, setFilter] = useState<TemplateFilter>("all");
  const visibleTemplates = TEMPLATE_IDS.filter((id) => matchesFilter(id, filter));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="t-h2">Select a template</h1>
        <p className="t-body text-muted-foreground">
          Pick a starting point — you can change it anytime once you&apos;re in the builder.
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {TEMPLATE_FILTERS.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setFilter(option)}
            aria-pressed={filter === option}
            className={cn(
              "t-caption cursor-pointer rounded-full border px-3 py-1 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              filter === option
                ? "border-foreground bg-foreground text-background"
                : "border-border text-muted-foreground hover:bg-muted",
            )}
          >
            {tt(`filters.${option}`)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {visibleTemplates.map((id) => {
          const caps = TEMPLATE_METADATA[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={cn(
                "flex cursor-pointer flex-col gap-2 rounded-lg border-2 p-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                value === id ? "border-primary" : "border-transparent hover:border-border",
              )}
            >
              <div
                aria-hidden="true"
                className="h-52 w-full overflow-hidden rounded-md border border-border bg-background"
              >
                <div className="w-[310%] origin-top-left scale-[0.32]">
                  <ResumePreview
                    {...SAMPLE_DATA}
                    documentLanguage={sample.language}
                    documentMessages={sample.messages}
                    templateId={id}
                    accentColor={null}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="t-body font-medium">{tt(`names.${id}`)}</span>
                {caps.atsFriendly && (
                  <span className="t-caption rounded bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                    ATS
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SocialStep({
  templateId,
  onBack,
  onSkip,
}: {
  templateId: TemplateId;
  onBack: () => void;
  onSkip: () => void;
}) {
  const redirectTo = `/builder/new?step=name&template=${templateId}`;

  return (
    <div className="flex flex-col items-start gap-4">
      <div>
        <h1 className="t-h2">Connect your social profile</h1>
        <p className="t-body text-muted-foreground">
          Prefill your resume with data from your social profile.
        </p>
      </div>
      <form action={githubSignInAction.bind(null, redirectTo)}>
        <Button type="submit" variant="outline">
          Continue with GitHub
        </Button>
      </form>
      <div className="mt-4 flex gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button type="button" variant="ghost" onClick={onSkip}>
          Skip
        </Button>
      </div>
    </div>
  );
}

function NameStep({
  firstName,
  lastName,
  onFirstNameChange,
  onLastNameChange,
  onBack,
  onContinue,
}: {
  firstName: string;
  lastName: string;
  onFirstNameChange: (value: string) => void;
  onLastNameChange: (value: string) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onContinue();
      }}
      className="flex w-full max-w-sm flex-col gap-4"
    >
      <div>
        <h1 className="t-h2">Add your name</h1>
        <p className="t-body text-muted-foreground">
          You made a great template selection! Now let&apos;s add your name to it.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="onboarding-first-name">First Name</Label>
        <Input
          id="onboarding-first-name"
          value={firstName}
          onChange={(event) => onFirstNameChange(event.target.value)}
          autoFocus
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="onboarding-last-name">Last Name</Label>
        <Input
          id="onboarding-last-name"
          value={lastName}
          onChange={(event) => onLastNameChange(event.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" disabled={!firstName.trim()}>
          Continue
        </Button>
      </div>
    </form>
  );
}

function ContactStep({
  templateId,
  fullName,
  signedIn,
  signedInEmail,
  onBack,
}: {
  templateId: TemplateId;
  fullName: string;
  signedIn: boolean;
  signedInEmail: string | null;
  onBack: () => void;
}) {
  const router = useRouter();
  const [email, setEmail] = useState(signedInEmail ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);

    if (signedIn) {
      const result = await finishOnboardingAction({ templateId, fullName, email });
      setSubmitting(false);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      router.push(`/builder/${result.id}`);
      return;
    }

    const redirectTo = `/builder/new/finish?template=${templateId}&name=${encodeURIComponent(fullName)}&email=${encodeURIComponent(email)}`;
    const result = await claimEmailAction({ email, name: fullName }, redirectTo);
    setSubmitting(false);
    if (result?.error) {
      setError(result.error);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        handleSubmit();
      }}
      className="flex w-full max-w-sm flex-col gap-4"
    >
      <div>
        <h1 className="t-h2">Supply contact information</h1>
        <p className="t-body text-muted-foreground">
          It&apos;s important to let employers know how to contact you. Enter your email address
          below.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="onboarding-email">Email</Label>
        <Input
          id="onboarding-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          readOnly={signedIn}
          autoFocus={!signedIn}
        />
      </div>
      {error && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onBack} disabled={submitting}>
          Back
        </Button>
        <Button type="submit" disabled={submitting || !email.trim()}>
          {submitting ? "Creating your resume…" : "Continue"}
        </Button>
      </div>
    </form>
  );
}
