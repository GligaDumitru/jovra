import type { PersonalDetailsInput } from "@/lib/validations/resume";

export function ResumePreview({ personalDetails }: { personalDetails: PersonalDetailsInput }) {
  const contactLine = [
    personalDetails.email,
    personalDetails.phone,
    personalDetails.location,
    personalDetails.website,
  ].filter(Boolean);

  return (
    <div className="rounded-lg border border-border bg-card p-8 text-card-foreground shadow-sm">
      <h2 className="text-2xl font-semibold">{personalDetails.fullName || "Your name"}</h2>
      {personalDetails.headline && (
        <p className="text-muted-foreground">{personalDetails.headline}</p>
      )}
      {contactLine.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
          {contactLine.join(" · ")}
        </p>
      )}
      {personalDetails.summary && (
        <p className="mt-4 whitespace-pre-line text-sm">{personalDetails.summary}</p>
      )}
    </div>
  );
}
