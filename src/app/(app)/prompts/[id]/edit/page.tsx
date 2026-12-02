import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PromptForm } from "@/components/prompts/prompt-form";
import { PromptFormSkeleton } from "@/components/prompts/prompt-form-skeleton";
import { isClaudeSetUp } from "@/lib/ai/claude";
import { getMyOptimization } from "@/lib/optimizations/queries";
import { toFormValues } from "@/lib/prompts/form-values";
import { getMyPrompt, getMyPromptFormOptions } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "Edit prompt" };

export default function EditPromptPage({
  params,
  searchParams,
}: PageProps<"/prompts/[id]/edit">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <Suspense fallback={<EditPromptSkeleton />}>
        <EditPrompt params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function EditPrompt({
  params,
  searchParams,
}: PageProps<"/prompts/[id]/edit">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  // `?optimization=` starts from that suggestion's text, if it's undecided.
  const runId =
    typeof query.optimization === "string" ? query.optimization : undefined;
  const [prompt, run] = await Promise.all([
    getMyPrompt(id),
    runId ? getMyOptimization(id, runId) : null,
  ]);
  if (!prompt) notFound();
  // Folders, categories and tags from the prompt's own library.
  const options = await getMyPromptFormOptions(prompt.workspaceId);
  const suggestion =
    run?.status === "PENDING"
      ? { id: run.id, body: run.optimizedPrompt, summary: run.summary }
      : undefined;

  return (
    <>
      <div className="space-y-2">
        <Link
          href={`/prompts/${prompt.id}`}
          className="inline-flex w-fit max-w-full items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{prompt.title}</span>
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {suggestion ? "Edit Claude's suggestion" : "Edit prompt"}
        </h1>
      </div>
      <PromptForm
        // A save changes updatedAt, so the next visit starts from the saved values
        // instead of a draft kept from before.
        key={`${prompt.updatedAt.toISOString()} ${suggestion?.id ?? ""}`}
        promptId={prompt.id}
        initialValues={toFormValues(prompt)}
        suggestion={suggestion}
        options={options}
        cancelHref={`/prompts/${prompt.id}`}
        aiReady={isClaudeSetUp()}
      />
    </>
  );
}

function EditPromptSkeleton() {
  return (
    <>
      <div className="space-y-2">
        <div className="h-5" />
        <h1 className="text-2xl font-semibold tracking-tight">Edit prompt</h1>
      </div>
      <PromptFormSkeleton />
    </>
  );
}
