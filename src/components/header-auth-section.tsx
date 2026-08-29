import Link from "next/link";

import { logoutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth/dal";

export async function HeaderAuthSection() {
  const session = await getSession();

  if (session?.user) {
    return (
      <>
        <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
          My resumes
        </Link>
        <Link href="/account" className="text-sm text-muted-foreground hover:text-foreground">
          {session.user.name ?? session.user.email}
        </Link>
        <form action={logoutAction}>
          <Button type="submit" variant="outline" size="sm">
            Log out
          </Button>
        </form>
      </>
    );
  }

  return (
    <>
      <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground">
        Sign in
      </Link>
      <Link href="/register">
        <Button size="sm">Register</Button>
      </Link>
    </>
  );
}
