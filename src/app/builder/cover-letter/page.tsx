import type { Metadata } from "next";

import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import { getActiveResume } from "@/lib/resume/service";
import { defaultCoverLetter } from "@/lib/validations/resume";

export const metadata: Metadata = {
  title: "Cover letter",
  robots: { index: false },
};

export default async function CoverLetterPage() {
  const resume = await getActiveResume();

  return (
    <CoverLetterShell
      initialCoverLetter={resume?.coverLetter ?? defaultCoverLetter}
    />
  );
}
