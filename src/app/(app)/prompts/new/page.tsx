import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PromptForm } from "@/components/prompts/prompt-form";
import { PromptFormSkeleton } from "@/components/prompts/prompt-form-skeleton";
import { getMyPromptFormOptions } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "New prompt" };

export default function NewPromptPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-2">
        <Link
          href="/"
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
          All prompts
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">New prompt</h1>
      </div>
      {/* Loads the user's folders, categories and tags, so it reads the session. */}
      <Suspense fallback={<PromptFormSkeleton />}>
        <NewPromptForm />
      </Suspense>
    </div>
  );
}

async function NewPromptForm() {
  const options = await getMyPromptFormOptions();
  return <PromptForm options={options} cancelHref="/" />;
}
