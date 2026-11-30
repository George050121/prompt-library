import type { Metadata } from "next";

import { ImportFlow } from "@/components/import-export/import-flow";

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
      <ImportFlow />
    </div>
  );
}
