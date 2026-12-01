import { ArrowLeft, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { OptimizationList } from "@/components/optimizations/optimization-list";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { pluralize } from "@/lib/format";
import { getMyOptimizationHistory } from "@/lib/optimizations/queries";

export const metadata: Metadata = { title: "Optimizations" };

// Every optimization of a prompt, newest first. The prompt's page shows the
// latest few and links here.

export default function OptimizationsPage({
  params,
}: PageProps<"/prompts/[id]/optimizations">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<OptimizationsSkeleton />}>
        <Optimizations params={params} />
      </Suspense>
    </div>
  );
}

async function Optimizations({
  params,
}: Pick<PageProps<"/prompts/[id]/optimizations">, "params">) {
  const { id } = await params;
  const history = await getMyOptimizationHistory(id);
  if (!history) notFound();
  const now = new Date();

  return (
    <>
      <div className="space-y-2">
        <Link
          href={`/prompts/${id}`}
          className="inline-flex w-fit max-w-full items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{history.prompt.title}</span>
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Optimizations</h1>
        {history.total > 0 ? (
          <p className="text-sm text-muted-foreground">
            {pluralize(history.total, "suggestion")} from Claude, newest first.
          </p>
        ) : null}
      </div>
      {history.total > 0 ? (
        <div className="max-w-3xl">
          <OptimizationList promptId={id} runs={history.runs} now={now} />
        </div>
      ) : (
        <EmptyState
          icon={Sparkles}
          title="No optimizations yet"
          description="Use Optimize on the prompt’s page to get Claude’s suggestions. You see what would change, and why, before your prompt is touched."
        >
          <Link
            href={`/prompts/${id}`}
            className={buttonVariants({ variant: "outline" })}
          >
            <ArrowLeft data-icon="inline-start" aria-hidden />
            Back to the prompt
          </Link>
        </EmptyState>
      )}
    </>
  );
}

function OptimizationsSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      role="status"
      aria-label="Loading optimizations"
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-40" />
        <h1 className="text-2xl font-semibold tracking-tight">Optimizations</h1>
        <Skeleton className="h-4 w-56" />
      </div>
      <Skeleton className="h-64 w-full max-w-3xl rounded-xl" />
    </div>
  );
}
