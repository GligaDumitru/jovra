import { NextResponse } from "next/server";
import { z } from "zod";

import { requestPasswordReset } from "@/lib/auth/service";
import { consumeEmailRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validations/auth";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = forgotPasswordSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: z.flattenError(parsed.error).fieldErrors }, { status: 400 });
  }

  // Metered per recipient, with a per-source ceiling alongside it — see
  // consumeEmailRateLimit.
  const limit = await consumeEmailRateLimit(parsed.data.email);
  if (!limit.allowed) {
    return rateLimitResponse(limit);
  }

  await requestPasswordReset(parsed.data.email);

  // Always success — don't leak whether the email is registered.
  return NextResponse.json({ success: true });
}
