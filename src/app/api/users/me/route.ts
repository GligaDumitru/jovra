import { NextResponse } from "next/server";
import { z } from "zod";

import { requireUser } from "@/lib/auth/dal";
import { getProfile, updateProfile } from "@/lib/auth/service";
import { updateUserSchema } from "@/lib/validations/auth";

export async function GET() {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const profile = await getProfile(user.id);
  if (!profile) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ user: profile });
}

export async function PATCH(request: Request) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: z.flattenError(parsed.error).fieldErrors },
      { status: 400 },
    );
  }

  const profile = await updateProfile(user.id, parsed.data);
  return NextResponse.json({ user: profile });
}
