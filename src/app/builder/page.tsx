import { BuilderShell } from "@/components/builder/builder-shell";
import { getActiveResume } from "@/lib/resume/service";
import { defaultPersonalDetails } from "@/lib/validations/resume";

export default async function BuilderPage() {
  const resume = await getActiveResume();

  return (
    <BuilderShell initialPersonalDetails={resume?.personalDetails ?? defaultPersonalDetails} />
  );
}
