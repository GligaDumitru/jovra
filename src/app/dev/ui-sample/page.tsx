"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const feedbackSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.email("Enter a valid email"),
});

type FeedbackInput = z.infer<typeof feedbackSchema>;

export default function UiSamplePage() {
  const [submitted, setSubmitted] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FeedbackInput>({
    resolver: zodResolver(feedbackSchema),
    mode: "onTouched",
  });

  function onSubmit(data: FeedbackInput) {
    setSubmitted(data.email);
  }

  function onClear() {
    reset();
    setSubmitted(null);
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10 md:gap-8">
      <h1 className="t-h1">UI rules sample</h1>

      <Card>
        <CardHeader>
          <CardTitle>Stay in the loop</CardTitle>
          <CardDescription>We send one email when a template ships. Nothing else.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="flex w-full max-w-sm flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sample-name">Name</Label>
              <Input
                id="sample-name"
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? "sample-name-error" : undefined}
                {...register("name")}
              />
              {errors.name && (
                <p id="sample-name-error" className="t-body text-destructive">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sample-email">Email</Label>
              <Input
                id="sample-email"
                type="email"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? "sample-email-error" : undefined}
                {...register("email")}
              />
              {errors.email && (
                <p id="sample-email-error" className="t-body text-destructive">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="lg" disabled={isSubmitting}>
                Sign up
              </Button>
              <Button type="button" variant="ghost" size="lg" onClick={onClear}>
                Clear
              </Button>
            </div>

            {submitted && (
              <p aria-live="polite" className="t-body text-muted-foreground">
                Signed up with {submitted}
              </p>
            )}
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
