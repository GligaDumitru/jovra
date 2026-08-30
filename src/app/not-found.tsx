import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      {/* t-editorial (Instrument Serif) is meant for at most one editorial
      statement per page — this "404" digit is exactly that use, per the
      brand spec's own explicit mock (76px, accent color). */}
      <p className="t-editorial text-[76px] text-primary" aria-hidden="true">
        404
      </p>
      <h1 className="text-[15px] font-bold">This page didn&apos;t make the cut</h1>
      <p className="max-w-md text-[13px] text-muted-foreground">
        The page you&apos;re looking for doesn&apos;t exist or may have moved.
      </p>
      <Button variant="outline" nativeButton={false} render={<Link href="/">Back home</Link>} />
    </main>
  );
}
