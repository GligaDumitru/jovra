import type { AutosaveStatus } from "@/lib/resume/use-autosave";

export function AutosaveStatusLabel({ status }: { status: AutosaveStatus }) {
  return (
    <p className="text-xs text-muted-foreground">
      {status === "saving" && "Saving…"}
      {status === "saved" && "Saved"}
      {status === "error" && "Couldn't save — retrying on your next change"}
    </p>
  );
}
