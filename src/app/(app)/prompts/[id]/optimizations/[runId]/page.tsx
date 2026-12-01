import { ArrowLeft, History, Info, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Suspense } from "react";

import { ReviewActions } from "@/components/optimizations/review-actions";
import { DiffViewToggle } from "@/components/prompts/diff-view-toggle";
import { DiffLines, DiffStats } from "@/components/prompts/version-diff";
import { TestRunPanel } from "@/components/test-runs/test-run-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isClaudeSetUp } from "@/lib/ai/claude";
import { formatDateTime, formatRelativeTime } from "@/lib/format";
import { optimizationHref, parseReviewView } from "@/lib/optimizations/paths";
import { getMyOptimization } from "@/lib/optimizations/queries";
import { diffText } from "@/lib/prompts/diff";
import { historyHref } from "@/lib/prompts/history-params";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Optimized prompt" };

// The review screen for an optimization: what Claude changed in the prompt,
// side by side or inline, with its summary and the reason for each change,
// and buttons to accept it, edit it first, discard it or try again.

export default function OptimizationPage({
  params,
  searchParams,
}: PageProps<"/prompts/[id]/optimizations/[runId]">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<ReviewSkeleton />}>
        <Review params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const statusLabels = {
  PENDING: null,
  ACCEPTED: "Accepted",
  DISCARDED: "Discarded",
} as const;

async function Review({
  params,
  searchParams,
}: PageProps<"/prompts/[id]/optimizations/[runId]">) {
  const [{ id, runId }, view] = await Promise.all([
    params,
    searchParams.then((query) => parseReviewView(query.view)),
  ]);
  const run = await getMyOptimization(id, runId);
  if (!run) notFound();
  const diff = diffText(run.original.body, run.optimizedPrompt);
  const unchanged = diff.added === 0 && diff.removed === 0;
  const status = statusLabels[run.status];
  // Only matters while the suggestion is undecided: accepting it is itself
  // what moves the prompt to a newer version.
  const outdated =
    run.status === "PENDING" && run.prompt.currentVersion !== run.inputVersion;
  const now = new Date();
  const aiReady = isClaudeSetUp();

  return (
    <>
      <div className="space-y-2">
        <Link
          href={`/prompts/${id}`}
          className="inline-flex w-fit max-w-full items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{run.prompt.title}</span>
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            Optimized prompt
            {status ? <Badge variant="secondary">{status}</Badge> : null}
          </h1>
          {run.status === "PENDING" ? (
            <ReviewActions
              promptId={id}
              runId={runId}
              goal={run.goal}
              bodyLength={run.prompt.bodyLength}
              aiReady={aiReady}
            />
          ) : run.resultVersion !== null ? (
            <Link
              href={historyHref(id, { version: run.resultVersion })}
              className={buttonVariants({ variant: "outline" })}
            >
              <History data-icon="inline-start" aria-hidden />
              See version {run.resultVersion}
            </Link>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          From version {run.inputVersion}
          {run.goal ? (
            <>
              {" · "}Goal:{" "}
              <span className="break-words text-foreground">{run.goal}</span>
            </>
          ) : null}
          {" · "}
          <time
            dateTime={run.createdAt.toISOString()}
            title={formatDateTime(run.createdAt)}
          >
            {formatRelativeTime(run.createdAt, now)}
          </time>
        </p>
      </div>

      <p className="max-w-prose text-base break-words">{run.summary}</p>

      {run.lostVariables.length > 0 ||
      run.addedVariables.length > 0 ||
      outdated ? (
        <div className="flex max-w-prose flex-col gap-2">
          {run.lostVariables.length > 0 ? (
            <Notice tone="warning">
              Missing from the optimized prompt:{" "}
              <Variables names={run.lostVariables} />. Claude was asked to keep{" "}
              {run.lostVariables.length === 1 ? "it" : "them"}, so add{" "}
              {run.lostVariables.length === 1 ? "it" : "them"} back if you use
              this version.
            </Notice>
          ) : null}
          {run.addedVariables.length > 0 ? (
            <Notice>
              New in the optimized prompt:{" "}
              <Variables names={run.addedVariables} />. You&apos;ll fill{" "}
              {run.addedVariables.length === 1 ? "it" : "them"} in when you copy
              the prompt.
            </Notice>
          ) : null}
          {outdated ? (
            <Notice>
              The prompt has changed since: it&apos;s at version{" "}
              {run.prompt.currentVersion} now, and this suggestion is based on
              version {run.inputVersion}. Accepting it replaces the current
              text, which stays in the history.
            </Notice>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="why-heading" className="space-y-3">
        <h2 id="why-heading" className="text-lg font-semibold">
          What changed and why
        </h2>
        {run.changes.length > 0 ? (
          <ol className="divide-y rounded-xl border">
            {run.changes.map((change, index) => (
              <li key={index} className="flex gap-3 p-4 text-sm">
                <span
                  aria-hidden
                  className="w-5 shrink-0 text-right text-muted-foreground tabular-nums"
                >
                  {index + 1}.
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="font-medium break-words">
                    {change.description}
                  </p>
                  <p className="break-words text-muted-foreground">
                    {change.reason}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">
            Claude didn&apos;t list its changes for this one.
          </p>
        )}
      </section>

      <section aria-labelledby="diff-heading" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="diff-heading" className="text-lg font-semibold">
            Original and optimized
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {unchanged ? null : (
              <DiffViewToggle
                view={view}
                hrefs={{
                  inline: optimizationHref(id, runId, "inline"),
                  split: optimizationHref(id, runId, "split"),
                }}
              />
            )}
            <TestRunPanel
              promptId={id}
              title={run.prompt.title}
              targets={[
                {
                  label: `Original (version ${run.inputVersion})`,
                  source: "original",
                  runId,
                  body: run.original.body,
                },
                {
                  label: "Optimized",
                  source: "optimized",
                  runId,
                  body: run.optimizedPrompt,
                },
              ]}
              ready={aiReady}
            />
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b bg-muted/40 px-4 py-2 text-sm">
            <span className="font-medium">
              Changes from version {run.inputVersion}
            </span>
            <DiffStats diff={diff} />
          </div>
          {unchanged ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              The optimized prompt is the same as the original.
            </p>
          ) : (
            <div className="py-2">
              <DiffLines
                diff={diff}
                view={view}
                columns={[
                  `Original (version ${run.inputVersion})`,
                  "Optimized",
                ]}
              />
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warning";
  children: ReactNode;
}) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <p
      className={cn(
        "flex gap-2 rounded-lg border px-3 py-2 text-sm",
        tone === "warning"
          ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
          : "bg-muted/40",
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "warning"
            ? "text-amber-600 dark:text-amber-400"
            : "text-muted-foreground",
        )}
      />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

/** {{name}}, {{topic}} and {{sender}}, in code style. */
function Variables({ names }: { names: string[] }) {
  return names.map((name, index) => (
    <span key={name}>
      {index > 0 ? (index === names.length - 1 ? " and " : ", ") : null}
      <code className="rounded bg-muted px-1 font-mono text-[0.8125rem]">
        {name}
      </code>
    </span>
  ));
}

function ReviewSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      role="status"
      aria-label="Loading optimized prompt"
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-40" />
        <h1 className="text-2xl font-semibold tracking-tight">
          Optimized prompt
        </h1>
        <Skeleton className="h-4 w-56" />
      </div>
      <Skeleton className="h-12 w-full max-w-prose" />
      <Skeleton className="h-32 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
