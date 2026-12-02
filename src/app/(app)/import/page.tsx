import type { Metadata } from "next";

import { ImportFlow } from "@/components/import-export/import-flow";
import { AddStarterPromptsButton } from "@/components/starter-prompts/add-starter-prompts-button";
import { STARTER_PROMPT_COUNT } from "@/lib/starter-prompts/data";

export const metadata: Metadata = { title: "Import prompts" };

export default function ImportPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Import prompts
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Bring in a Prompt Library export, Markdown or text files, or text you
          paste. You’ll see what it adds before anything changes.
        </p>
      </div>
      <section
        aria-labelledby="starter-prompts-heading"
        className="flex max-w-3xl flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1">
          <h2 id="starter-prompts-heading" className="font-medium">
            Starter prompts
          </h2>
          <p className="text-sm text-muted-foreground">
            {STARTER_PROMPT_COUNT} ready-made prompts for writing, work, coding,
            learning, planning and job hunting, in a Starter prompts folder.
            Ones you already have are skipped.
          </p>
        </div>
        <div className="shrink-0">
          <AddStarterPromptsButton variant="outline" />
        </div>
      </section>
      <ImportFlow />
    </div>
  );
}
