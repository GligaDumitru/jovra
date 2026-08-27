import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import { getActiveResume } from "@/lib/resume/service";
import { defaultCoverLetter } from "@/lib/validations/resume";

export default async function CoverLetterPage() {
  const resume = await getActiveResume();

  return <CoverLetterShell initialCoverLetter={resume?.coverLetter ?? defaultCoverLetter} />;
}
