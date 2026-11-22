import { BookOpen, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";

// Placeholder home page. The real library view replaces this in PRO-10.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-24 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
        <BookOpen className="size-6" aria-hidden />
      </div>
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          Prompt Library
        </h1>
        <p className="max-w-md text-muted-foreground">
          Save, organize and optimize your prompts.
        </p>
      </div>
      <Button size="lg" disabled>
        <Plus data-icon="inline-start" aria-hidden />
        New prompt
      </Button>
      <p className="text-sm text-muted-foreground">Coming soon</p>
    </main>
  );
}
