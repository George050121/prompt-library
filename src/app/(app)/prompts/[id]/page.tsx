import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { FolderBreadcrumb } from "@/components/folders/folder-breadcrumb";
import { OptimizationList } from "@/components/optimizations/optimization-list";
import { OptimizeButton } from "@/components/optimizations/optimize-button";
import { PersonAvatar, personName } from "@/components/person-avatar";
import { FavoriteButton } from "@/components/prompts/favorite-button";
import { PromptActions } from "@/components/prompts/prompt-actions";
import {
  CategoryBadge,
  TagList,
  UpdatedAt,
} from "@/components/prompts/prompt-meta";
import { TemplateText } from "@/components/prompts/template-text";
import { TestRunPanel } from "@/components/test-runs/test-run-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { CLAUDE_ERROR_MESSAGES, isClaudeSetUp } from "@/lib/ai/claude";
import { formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";
import { getMyOptimizationHistory } from "@/lib/optimizations/queries";
import { libraryPath } from "@/lib/library/paths";
import { getMyLibraries } from "@/lib/library/queries";
import { getMyPromptDetails } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "Prompt" };

// How many optimizations the prompt's page lists before "See all".
const RECENT_OPTIMIZATIONS = 5;

export default function PromptPage({ params }: PageProps<"/prompts/[id]">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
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
  const [details, libraries, optimizations] = await Promise.all([
    getMyPromptDetails(id),
    getMyLibraries(),
    getMyOptimizationHistory(id, { limit: RECENT_OPTIMIZATIONS }),
  ]);
  if (!details) notFound();
  const { prompt, folderTrail, lastEditor } = details;
  const now = new Date();
  const aiReady = isClaudeSetUp();

  return (
    <>
      <FolderBreadcrumb trail={folderTrail} workspace={prompt.workspace} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <article className="min-w-0 space-y-5">
          <header className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-2">
                <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">
                  {prompt.title}
                </h1>
                <FavoriteButton prompt={prompt} size="icon" />
              </div>
              <PromptActions
                prompt={{
                  id: prompt.id,
                  title: prompt.title,
                  body: prompt.body,
                  workspaceId: prompt.workspaceId,
                  folder: prompt.folder,
                }}
                libraries={libraries}
              />
            </div>
            {prompt.description ? (
              <p className="break-words whitespace-pre-line text-muted-foreground">
                {prompt.description}
              </p>
            ) : null}
            {prompt.category || prompt.tags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {prompt.category ? (
                  <CategoryBadge category={prompt.category} />
                ) : null}
                <TagList tags={prompt.tags} max={20} />
              </div>
            ) : null}
          </header>

          <section aria-label="Prompt text">
            <pre className="overflow-x-auto rounded-xl border bg-muted/40 p-4 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap">
              <TemplateText text={prompt.body} />
            </pre>
          </section>

          {optimizations && optimizations.total > 0 ? (
            <section
              aria-labelledby="prompt-optimizations"
              className="space-y-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="prompt-optimizations" className="text-lg font-semibold">
                  Optimizations
                </h2>
                {optimizations.total > optimizations.runs.length ? (
                  <Link
                    href={`/prompts/${prompt.id}/optimizations`}
                    className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    See all {optimizations.total}
                  </Link>
                ) : null}
              </div>
              <OptimizationList
                promptId={prompt.id}
                runs={optimizations.runs}
                now={now}
              />
            </section>
          ) : null}
        </article>

        <aside className="flex flex-col gap-4">
          <section
            aria-labelledby="prompt-details"
            className="rounded-xl border p-4"
          >
            <h2 id="prompt-details" className="mb-3 text-sm font-medium">
              Details
            </h2>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              {/* Shared prompts say where, and so who can see them. */}
              {prompt.workspace ? (
                <>
                  <dt className="text-muted-foreground">Workspace</dt>
                  <dd className="break-words">
                    <Link
                      href={libraryPath(prompt.workspace.id)}
                      className="underline-offset-4 hover:underline"
                    >
                      {prompt.workspace.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      Everyone in it can see and change this prompt
                    </span>
                  </dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">Folder</dt>
              <dd className="break-words">
                {folderTrail.length > 0
                  ? folderTrail.map((folder) => folder.name).join(" / ")
                  : "None"}
              </dd>
              <dt className="text-muted-foreground">Created</dt>
              <dd>
                <time dateTime={prompt.createdAt.toISOString()}>
                  {formatDateTime(prompt.createdAt)}
                </time>
              </dd>
              <dt className="text-muted-foreground">Updated</dt>
              <dd>
                <UpdatedAt date={prompt.updatedAt} now={now} />
              </dd>
              {/* Only a workspace's prompts have one: see getPromptDetails. */}
              {lastEditor ? (
                <>
                  <dt className="text-muted-foreground">Last edited by</dt>
                  <dd className="flex min-w-0 items-center gap-1.5">
                    <PersonAvatar person={lastEditor} size="sm" />
                    <span className="min-w-0 break-words">
                      {personName(lastEditor.name)}
                    </span>
                  </dd>
                </>
              ) : null}
              {/* Copies and test runs both count. */}
              <dt className="text-muted-foreground">Used</dt>
              <dd>
                {prompt.usageCount > 0
                  ? pluralize(prompt.usageCount, "time")
                  : "Not yet"}
                {prompt.lastUsedAt ? (
                  <span className="block text-xs text-muted-foreground">
                    Last{" "}
                    <time
                      dateTime={prompt.lastUsedAt.toISOString()}
                      title={formatDateTime(prompt.lastUsedAt)}
                    >
                      {formatRelativeTime(prompt.lastUsedAt, now)}
                    </time>
                  </span>
                ) : null}
              </dd>
              <dt className="text-muted-foreground">History</dt>
              <dd>
                {pluralize(prompt.versionCount, "version")}
                <Link
                  href={`/prompts/${prompt.id}/history`}
                  className="block text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  View history
                </Link>
              </dd>
            </dl>
          </section>

          {/* Optimize and Test run use Claude. */}
          <section
            aria-labelledby="prompt-ai"
            className="rounded-xl border p-4"
          >
            <h2 id="prompt-ai" className="text-sm font-medium">
              Improve with AI
            </h2>
            <p
              id="prompt-ai-description"
              className="mt-1 mb-3 text-sm text-muted-foreground"
            >
              {aiReady
                ? "Let Claude suggest a better version, and see what it changed and why before your prompt is touched. Or test-run the prompt to see what it produces."
                : CLAUDE_ERROR_MESSAGES.not_set_up}
            </p>
            <div className="flex flex-wrap gap-2">
              <OptimizeButton
                promptId={prompt.id}
                bodyLength={prompt.body.length}
                ready={aiReady}
                describedBy={aiReady ? undefined : "prompt-ai-description"}
              />
              <TestRunPanel
                promptId={prompt.id}
                title={prompt.title}
                targets={[
                  { label: "Answer", source: "current", body: prompt.body },
                ]}
                ready={aiReady}
                describedBy={aiReady ? undefined : "prompt-ai-description"}
              />
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function PromptSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      role="status"
      aria-label="Loading prompt"
    >
      <Skeleton className="h-4 w-40" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
