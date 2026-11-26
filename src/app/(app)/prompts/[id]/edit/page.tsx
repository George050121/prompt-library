import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PromptForm } from "@/components/prompts/prompt-form";
import { PromptFormSkeleton } from "@/components/prompts/prompt-form-skeleton";
import { isClaudeSetUp } from "@/lib/ai/claude";
import { toFormValues } from "@/lib/prompts/form-values";
import { getMyPrompt, getMyPromptFormOptions } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "Edit prompt" };

export default function EditPromptPage({
  params,
}: PageProps<"/prompts/[id]/edit">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <Suspense fallback={<EditPromptSkeleton />}>
        <EditPrompt params={params} />
      </Suspense>
    </div>
  );
}

async function EditPrompt({
  params,
}: Pick<PageProps<"/prompts/[id]/edit">, "params">) {
  const { id } = await params;
  const [prompt, options] = await Promise.all([
    getMyPrompt(id),
    getMyPromptFormOptions(),
  ]);
  if (!prompt) notFound();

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
        <h1 className="text-2xl font-semibold tracking-tight">Edit prompt</h1>
      </div>
      <PromptForm
        // A save changes updatedAt, so the next visit starts from the saved values
        // instead of a draft kept from before.
        key={prompt.updatedAt.toISOString()}
        promptId={prompt.id}
        initialValues={toFormValues(prompt)}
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
