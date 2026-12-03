import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PersonAvatar, personName } from "@/components/person-avatar";
import { RestoreVersionButton } from "@/components/prompts/restore-version-button";
import { TemplateText } from "@/components/prompts/template-text";
import { VersionControls } from "@/components/prompts/version-controls";
import { VersionDiff } from "@/components/prompts/version-diff";
import { VersionList } from "@/components/prompts/version-list";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { diffText } from "@/lib/prompts/diff";
import {
  parseHistoryParams,
  versionSourceLabel,
} from "@/lib/prompts/history-params";
import { getMyPromptHistory } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "Version history" };

export default function PromptHistoryPage({
  params,
  searchParams,
}: PageProps<"/prompts/[id]/history">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<HistorySkeleton />}>
        <History params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function History({
  params,
  searchParams,
}: PageProps<"/prompts/[id]/history">) {
  const [{ id }, query] = await Promise.all([
    params,
    searchParams.then(parseHistoryParams),
  ]);
  const history = await getMyPromptHistory(id, query);
  if (!history) notFound();
  const { prompt, versions, selected, compared, sameAsCurrent } = history;
  const current = versions[0]!.version;
  const isCurrent = selected.version === current;
  const now = new Date();
  // Only a workspace's prompts say who made each version: in the user's own
  // library it's always them.
  const showAuthors = prompt.workspaceId !== null;
  const author = showAuthors ? selected.author : null;

  // Changes always read from the older version to the newer one.
  const [before, after] =
    compared && compared.version < selected.version
      ? [compared, selected]
      : [selected, compared];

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
          Version history
        </h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <VersionList
          promptId={prompt.id}
          versions={versions}
          selected={selected.version}
          view={query.view}
          now={now}
          showAuthors={showAuthors}
        />

        <section
          aria-labelledby="version-heading"
          className="min-w-0 space-y-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <h2
                id="version-heading"
                className="flex items-center gap-2 text-lg font-semibold"
              >
                Version {selected.version}
                {isCurrent ? <Badge variant="secondary">Current</Badge> : null}
              </h2>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                {author ? <PersonAvatar person={author} size="sm" /> : null}
                <span className="min-w-0 break-words">
                  {versionSourceLabel(selected.source, selected.version)}
                  {author ? ` by ${personName(author.name)} ·` : null}{" "}
                  <time dateTime={selected.createdAt.toISOString()}>
                    {formatDateTime(selected.createdAt)}
                  </time>
                </span>
              </p>
              {selected.note ? (
                <p className="text-sm break-words">{selected.note}</p>
              ) : null}
            </div>
            {sameAsCurrent ? (
              isCurrent ? null : (
                <p className="text-sm text-muted-foreground">
                  Same as the current version
                </p>
              )
            ) : (
              <RestoreVersionButton
                promptId={prompt.id}
                version={selected.version}
                view={query.view}
              />
            )}
          </div>

          {versions.length > 1 ? (
            <VersionControls
              promptId={prompt.id}
              versions={versions.map((version) => version.version)}
              selected={selected.version}
              compare={compared?.version ?? null}
              view={query.view}
            />
          ) : (
            <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
              This is the only version so far. Each time you save a change, the
              earlier text is kept here, so you can compare versions and restore
              one.{" "}
              <Link
                href={`/prompts/${prompt.id}/edit`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Edit the prompt
              </Link>
            </p>
          )}

          {after ? (
            <VersionDiff
              before={before}
              after={after}
              diff={diffText(before.body, after.body)}
              view={query.view}
            />
          ) : (
            <div className="overflow-hidden rounded-xl border">
              <h3 className="border-b bg-muted/40 px-4 py-2 text-sm font-medium break-words">
                {selected.title}
              </h3>
              <pre className="overflow-x-auto p-4 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap">
                <TemplateText text={selected.body} />
              </pre>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function HistorySkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      role="status"
      aria-label="Loading version history"
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-40" />
        <h1 className="text-2xl font-semibold tracking-tight">
          Version history
        </h1>
      </div>
      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Skeleton className="h-64 w-full rounded-xl" />
        <div className="space-y-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
