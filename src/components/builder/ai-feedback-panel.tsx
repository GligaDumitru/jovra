"use client";

import { useEffect, useState } from "react";

import { critiqueResumeAction } from "@/app/actions/ai";
import { type AiError, AiErrorMessage, toAiError } from "@/components/builder/ai-error";
import { LoadingSkeleton } from "@/components/ui/loading";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { useResumeId } from "@/lib/resume/resume-id-context";
import type { ResumeCritique } from "@/lib/validations/ai";

function ScoreRowSkeleton() {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <LoadingSkeleton className="h-3.5 w-16" />
        <LoadingSkeleton className="h-3.5 w-8" />
      </div>
      <LoadingSkeleton className="h-2.5 w-full" />
    </div>
  );
}

function ScoreRow({ label, score, feedback }: { label: string; score: number; feedback: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="t-body font-medium">{label}</span>
        <span className="t-body text-muted-foreground">{score}/10</span>
      </div>
      <p className="t-caption text-muted-foreground">{feedback}</p>
    </div>
  );
}

// Floating AI-tools modal redesign (2026-08-30, direct user feedback: "no
// need to take space from the preview pdf... float small icon button for
// all kind of AI magic tools... inside modals") — this component is now
// pure content, fetching once on mount, rendered inside AiToolsFab's
// dialog rather than owning its own toggle button/Card chrome.
export function AiFeedbackPanel() {
  const t = useUiText("Builder.ai");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AiError | null>(null);
  const [critique, setCritique] = useState<ResumeCritique | null>(null);
  const resumeId = useResumeId();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      const result = await critiqueResumeAction(resumeId);
      if (cancelled) {
        return;
      }
      setLoading(false);
      const failure = toAiError(result);
      if (failure) {
        setError(failure);
        return;
      }
      if (result.data) {
        setCritique(result.data);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [resumeId]);

  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {loading && (
        <>
          <p className="sr-only">{t("reviewing")}</p>
          <ScoreRowSkeleton />
          <ScoreRowSkeleton />
          <ScoreRowSkeleton />
        </>
      )}
      {error && <AiErrorMessage error={error} className="t-body" />}
      {critique && (
        <>
          <ScoreRow
            label={t("clarity")}
            score={critique.clarity.score}
            feedback={critique.clarity.feedback}
          />
          <ScoreRow
            label={t("impact")}
            score={critique.impact.score}
            feedback={critique.impact.feedback}
          />
          <ScoreRow
            label={t("length")}
            score={critique.length.score}
            feedback={critique.length.feedback}
          />
          {critique.suggestions.length > 0 && (
            <div>
              <span className="t-body font-medium">{t("suggestions")}</span>
              <ul className="t-caption mt-1 list-disc pl-5 text-muted-foreground">
                {critique.suggestions.map((suggestion) => (
                  <li key={suggestion}>{suggestion}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
