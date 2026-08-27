import { NextResponse } from "next/server";
import { z } from "zod";

import { registerUser } from "@/lib/auth/service";
import { registerSchema } from "@/lib/validations/auth";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = registerSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: z.flattenError(parsed.error).fieldErrors },
      { status: 400 },
    );
  }

  const result = await registerUser(parsed.data);
  if ("error" in result) {
    const status = result.code === "email_taken" ? 409 : 502;
    return NextResponse.json({ error: result.error }, { status });
  }

  return NextResponse.json({ success: true }, { status: 201 });
}
