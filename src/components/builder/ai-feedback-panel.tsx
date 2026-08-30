"use client";

import { useState } from "react";

import { critiqueResumeAction } from "@/app/actions/ai";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useResumeId } from "@/lib/resume/resume-id-context";
import type { ResumeCritique } from "@/lib/validations/ai";

function ScoreRow({ label, score, feedback }: { label: string; score: number; feedback: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm text-muted-foreground">{score}/10</span>
      </div>
      <p className="text-xs text-muted-foreground">{feedback}</p>
    </div>
  );
}

export function AiFeedbackPanel() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [critique, setCritique] = useState<ResumeCritique | null>(null);
  const resumeId = useResumeId();

  async function handleOpen() {
    setOpen(true);
    if (critique) {
      return;
    }
    setLoading(true);
    setError(null);
    const result = await critiqueResumeAction(resumeId);
    setLoading(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    if (result.data) {
      setCritique(result.data);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={open ? () => setOpen(false) : handleOpen}
      >
        {open ? "Hide AI feedback" : "Get AI feedback"}
      </Button>
      {open && (
        <Card>
          <CardContent className="flex flex-col gap-3" aria-live="polite">
            {loading && <p className="text-sm text-muted-foreground">Reviewing your resume…</p>}
            {error && <p className="text-sm text-destructive">{error}</p>}
            {critique && (
              <>
                <ScoreRow
                  label="Clarity"
                  score={critique.clarity.score}
                  feedback={critique.clarity.feedback}
                />
                <ScoreRow
                  label="Impact"
                  score={critique.impact.score}
                  feedback={critique.impact.feedback}
                />
                <ScoreRow
                  label="Length"
                  score={critique.length.score}
                  feedback={critique.length.feedback}
                />
                {critique.suggestions.length > 0 && (
                  <div>
                    <span className="text-sm font-medium">Suggestions</span>
                    <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
                      {critique.suggestions.map((suggestion) => (
                        <li key={suggestion}>{suggestion}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
