import { ChevronRight, FlaskConical, Sparkles, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PromptActions } from "@/components/prompts/prompt-actions";
import {
  CategoryBadge,
  TagList,
  UpdatedAt,
} from "@/components/prompts/prompt-meta";
import { TemplateText } from "@/components/prompts/template-text";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { FolderCrumb } from "@/lib/folder-tree";
import { formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";
import { getMyPromptDetails } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "Prompt" };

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
  const details = await getMyPromptDetails(id);
  if (!details) notFound();
  const { prompt, folderTrail } = details;
  const now = new Date();

  return (
    <>
      <Breadcrumb folderTrail={folderTrail} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <article className="min-w-0 space-y-5">
          <header className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-2">
                <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">
                  {prompt.title}
                </h1>
                {/* Starring and unstarring comes in PRO-26. */}
                {prompt.isFavorite ? (
                  <span className="mt-1.5 shrink-0">
                    <Star
                      className="size-5 fill-amber-400 text-amber-400"
                      aria-hidden
                    />
                    <span className="sr-only">Favorite</span>
                  </span>
                ) : null}
              </div>
              <PromptActions
                prompt={{
                  id: prompt.id,
                  title: prompt.title,
                  body: prompt.body,
                }}
              />
            </div>
            {prompt.description ? (
              <p className="text-muted-foreground">{prompt.description}</p>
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
              <dt className="text-muted-foreground">Copied</dt>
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

          {/* Optimize (PRO-31) and Test run (PRO-33) use Claude. */}
          <section
            aria-labelledby="prompt-ai"
            className="rounded-xl border p-4"
          >
            <h2 id="prompt-ai" className="text-sm font-medium">
              Improve with AI
            </h2>
            <p className="mt-1 mb-3 text-sm text-muted-foreground">
              Coming soon: let Claude improve this prompt, or run it and see the
              result.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled>
                <Sparkles data-icon="inline-start" aria-hidden />
                Optimize
              </Button>
              <Button variant="outline" disabled>
                <FlaskConical data-icon="inline-start" aria-hidden />
                Test run
              </Button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

/**
 * All prompts › Work › Emails. Folder pages come in PRO-19, so for now only
 * "All prompts" is a link.
 */
function Breadcrumb({ folderTrail }: { folderTrail: FolderCrumb[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <li>
          <Link href="/" className="hover:text-foreground">
            All prompts
          </Link>
        </li>
        {folderTrail.map((folder) => (
          <li key={folder.id} className="flex items-center gap-1">
            <ChevronRight className="size-3.5" aria-hidden />
            <Link
              href={`/folders/${folder.id}`}
              className="hover:text-foreground"
            >
              {folder.name}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function PromptSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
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
