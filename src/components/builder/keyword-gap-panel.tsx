"use client";

import { useState } from "react";

import { analyzeJobDescriptionAction } from "@/app/actions/ai";
import { type AiError, AiErrorMessage, toAiError } from "@/components/builder/ai-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { LoadingSkeleton } from "@/components/ui/loading";
import { Textarea } from "@/components/ui/textarea";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { useResumeId } from "@/lib/resume/resume-id-context";
import type { KeywordGap } from "@/lib/validations/ai";

function KeywordChips({ keywords, tone }: { keywords: string[]; tone: "matched" | "missing" }) {
  if (keywords.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {keywords.map((keyword) => (
        <span
          key={keyword}
          className={
            tone === "matched"
              ? "t-caption rounded-full bg-primary/10 px-2.5 py-0.5 text-primary"
              : "t-caption rounded-full bg-destructive/10 px-2.5 py-0.5 text-destructive"
          }
        >
          {keyword}
        </span>
      ))}
    </div>
  );
}

export function KeywordGapPanel() {
  const t = useUiText("Builder.ai");
  const [jobDescription, setJobDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AiError | null>(null);
  const [result, setResult] = useState<KeywordGap | null>(null);
  const resumeId = useResumeId();

  async function handleAnalyze() {
    setLoading(true);
    setError(null);
    const response = await analyzeJobDescriptionAction(jobDescription, resumeId);
    setLoading(false);
    const failure = toAiError(response);
    if (failure) {
      setError(failure);
      return;
    }
    if (response.data) {
      setResult(response.data);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Label htmlFor="keyword-gap-job-description">{t("jobDescriptionLabel")}</Label>
      <Textarea
        id="keyword-gap-job-description"
        rows={4}
        value={jobDescription}
        onChange={(event) => setJobDescription(event.target.value)}
        placeholder={t("jobDescriptionPlaceholder")}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={loading}
        onClick={handleAnalyze}
        className="self-start"
      >
        {loading ? t("analyzing") : t("analyze")}
      </Button>
      {error && (
        <AiErrorMessage error={error} role="alert" aria-live="polite" className="t-caption" />
      )}
      {loading && (
        <div aria-live="polite" className="flex flex-col gap-3">
          <p className="sr-only">{t("analyzing")}</p>
          <div>
            <LoadingSkeleton className="mb-1.5 h-3 w-40" />
            <div className="flex flex-wrap gap-1.5">
              <LoadingSkeleton className="h-5 w-16 rounded-full" />
              <LoadingSkeleton className="h-5 w-20 rounded-full" />
              <LoadingSkeleton className="h-5 w-14 rounded-full" />
            </div>
          </div>
          <div>
            <LoadingSkeleton className="mb-1.5 h-3 w-36" />
            <div className="flex flex-wrap gap-1.5">
              <LoadingSkeleton className="h-5 w-16 rounded-full" />
              <LoadingSkeleton className="h-5 w-20 rounded-full" />
            </div>
          </div>
        </div>
      )}
      {result && (
        <div aria-live="polite" className="flex flex-col gap-3">
          <div>
            <p className="t-caption mb-1 font-medium text-muted-foreground">{t("matched")}</p>
            <KeywordChips keywords={result.matchedKeywords} tone="matched" />
          </div>
          <div>
            <p className="t-caption mb-1 font-medium text-muted-foreground">{t("missing")}</p>
            <KeywordChips keywords={result.missingKeywords} tone="missing" />
          </div>
        </div>
      )}
    </div>
  );
}
