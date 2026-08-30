import Link from "next/link";

import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth/dal";

export async function HomeCta() {
  const session = await getSession();

  if (session?.user) {
    return (
      <Link href="/account">
        <Button>Go to your account</Button>
      </Link>
    );
  }

  return (
    <div className="flex gap-3">
      <Link href="/register">
        <Button>Get started</Button>
      </Link>
      <Link href="/login">
        <Button variant="secondary">Sign in</Button>
      </Link>
    </div>
  );
}
