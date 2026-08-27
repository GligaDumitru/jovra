import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b px-6 py-4">
        <span className="text-lg font-semibold tracking-tight">Jovra</span>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">
          Foundation is up.
        </h1>
        <p className="max-w-md text-muted-foreground">
          Next.js, TypeScript, Tailwind, and shadcn/ui are wired together with a
          working light/dark theme. Everything else builds on top of this.
        </p>
        <Button>It works</Button>
      </main>
    </div>
  );
}
