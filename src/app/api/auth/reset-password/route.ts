import { NextResponse } from "next/server";
import { z } from "zod";

import { resetPassword } from "@/lib/auth/service";
import {
  consumeRateLimitForCaller,
  rateLimitResponse,
  refundRateLimitForCaller,
} from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validations/auth";

export async function POST(request: Request) {
  // Submitting a reset token is a credential attempt, even though the
  // token's own entropy makes guessing infeasible on its own.
  // Reserved up front and refunded on success, so only failed attempts
  // cost budget without a check-then-charge race — see src/auth.ts.
  const budget = await consumeRateLimitForCaller("auth-attempt");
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
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  await refundRateLimitForCaller("auth-attempt");

  return NextResponse.json({ success: true });
}
