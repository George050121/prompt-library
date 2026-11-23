import { ArrowLeft, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import {
  CategoryBadge,
  FolderLabel,
  TagList,
  UpdatedAt,
} from "@/components/prompts/prompt-meta";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { pluralize } from "@/lib/format";
import { getMyPrompt } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "Prompt" };

// A minimal prompt page so library cards open somewhere. The full page, with
// copy, duplicate, move and version history, comes in PRO-12.
export default function PromptPage({ params }: PageProps<"/prompts/[id]">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <Link
        href="/"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All prompts
      </Link>
      <Suspense fallback={<PromptSkeleton />}>
        <PromptDetails params={params} />
      </Suspense>
    </div>
  );
}

async function PromptDetails({
  params,
}: Pick<PageProps<"/prompts/[id]">, "params">) {
  const { id } = await params;
  const prompt = await getMyPrompt(id);
  if (!prompt) notFound();
  const now = new Date();

  return (
    <article className="max-w-3xl space-y-6">
      <header className="space-y-3">
        <div className="flex items-start justify-between gap-4">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">
            {prompt.title}
          </h1>
          <Link
            href={`/prompts/${prompt.id}/edit`}
            className={buttonVariants({ variant: "outline" })}
          >
            <Pencil data-icon="inline-start" aria-hidden />
            Edit
          </Link>
        </div>
        {prompt.description ? (
          <p className="text-muted-foreground">{prompt.description}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {prompt.category ? (
            <CategoryBadge category={prompt.category} />
          ) : null}
          {prompt.folder ? <FolderLabel folder={prompt.folder} /> : null}
          <span>
            Updated <UpdatedAt date={prompt.updatedAt} now={now} />
          </span>
          <span>{pluralize(prompt.versionCount, "version")}</span>
        </div>
        <TagList tags={prompt.tags} max={20} />
      </header>

      <pre className="rounded-xl border bg-muted/40 p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap">
        {prompt.body}
      </pre>

      <p className="text-sm text-muted-foreground">
        Copying and version history are coming soon.
      </p>
    </article>
  );
}

function PromptSkeleton() {
  return (
    <div
      className="max-w-3xl space-y-4"
      aria-busy="true"
      aria-label="Loading prompt"
    >
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  );
}
