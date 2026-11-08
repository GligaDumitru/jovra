import { NextResponse } from "next/server";
import { z } from "zod";

import { resetPassword } from "@/lib/auth/service";
import {
  consumeRateLimitForCaller,
  peekRateLimitForCaller,
  rateLimitResponse,
} from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validations/auth";

export async function POST(request: Request) {
  // Submitting a reset token is a credential attempt, even though the
  // token's own entropy makes guessing infeasible on its own.
  // Only a failed attempt costs budget — see src/auth.ts for why.
  const budget = await peekRateLimitForCaller("auth-attempt");
  if (!budget.allowed) {
    return rateLimitResponse(budget);
  }

  const body = await request.json();
  const parsed = resetPasswordSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: z.flattenError(parsed.error).fieldErrors }, { status: 400 });
  }

  const result = await resetPassword(parsed.data);
  if ("error" in result) {
    await consumeRateLimitForCaller("auth-attempt");
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
