import { ChevronRight, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CatalogItemActions } from "@/components/discover/catalog-item-actions";
import { WorkflowTags } from "@/components/discover/catalog-meta";
import { VideoPlayer } from "@/components/discover/video-player";
import { PersonAvatar } from "@/components/person-avatar";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { repoUrl } from "@/lib/catalog/attribution";
import { skillName } from "@/lib/catalog/copies";
import { getMyCatalogItem } from "@/lib/catalog/queries";
import { formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";

export const metadata: Metadata = { title: "Discover" };

const link = "underline-offset-4 hover:underline";

// One skill or prompt on Discover (PRO-58): its full text when its license
// lets Prompt Library copy it, otherwise a link to it. Either way, who made
// it, where it's from and its license, and any videos on how to use it
// (PRO-60).
export default function CatalogItemPage({
  params,
}: PageProps<"/discover/[id]">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<CatalogItemSkeleton />}>
        <CatalogItemDetails params={params} />
      </Suspense>
    </div>
  );
}

async function CatalogItemDetails({
  params,
}: Pick<PageProps<"/discover/[id]">, "params">) {
  const { id } = await params;
  const item = await getMyCatalogItem(id);
  if (!item) notFound();
  const now = new Date();
  const { author, source } = item;

  return (
    <>
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link href="/discover" className="hover:text-foreground">
              Discover
            </Link>
          </li>
          <li className="flex min-w-0 items-center gap-1">
            <ChevronRight className="size-3.5 shrink-0" aria-hidden />
            <span aria-current="page" className="truncate text-foreground">
              {item.name}
            </span>
          </li>
        </ol>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <article className="min-w-0 space-y-5">
          <header className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">
                {item.name}
              </h1>
              {item.content !== null ? (
                <CatalogItemActions
                  item={{
                    id: item.id,
                    name: item.name,
                    skillName: skillName(item),
                  }}
                />
              ) : null}
            </div>
            {item.description ? (
              <p className="break-words text-muted-foreground">
                {item.description}
              </p>
            ) : null}
            <WorkflowTags tags={item.tags} />
          </header>

          {item.videos.length > 0 ? <VideoPlayer videos={item.videos} /> : null}

          {item.content !== null ? (
            <section aria-label="Skill text">
              <pre className="overflow-x-auto rounded-xl border bg-muted/40 p-4 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap">
                {item.content}
              </pre>
            </section>
          ) : (
            <section
              aria-labelledby="skill-elsewhere"
              className="space-y-3 rounded-xl border border-dashed p-4"
            >
              <h2 id="skill-elsewhere" className="font-medium">
                Read it on GitHub
              </h2>
              <p className="text-sm text-muted-foreground">
                Prompt Library shows and copies a skill’s text only when its
                license allows that. This one’s license doesn’t, or hasn’t been
                confirmed, so you can’t add it to your library or export it from
                here. Its source has the full text and its terms.
              </p>
              <a href={item.url} className={buttonVariants()}>
                <ExternalLink data-icon="inline-start" aria-hidden />
                View on GitHub
              </a>
            </section>
          )}
        </article>

        <aside className="flex flex-col gap-4">
          <section
            aria-labelledby="skill-details"
            className="rounded-xl border p-4"
          >
            <h2 id="skill-details" className="mb-3 text-sm font-medium">
              Details
            </h2>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Author</dt>
              <dd className="flex min-w-0 items-center gap-1.5">
                <PersonAvatar
                  person={{ name: author.name, image: author.avatarUrl }}
                  size="sm"
                />
                <a href={author.url} className={`min-w-0 break-words ${link}`}>
                  {author.name}
                </a>
              </dd>
              <dt className="text-muted-foreground">Source</dt>
              <dd className="min-w-0 break-words">
                <a href={repoUrl(source.repo)} className={link}>
                  {source.repo}
                </a>
                <span className="block text-xs text-muted-foreground">
                  {pluralize(source.stars, "star")} on GitHub
                </span>
              </dd>
              <dt className="text-muted-foreground">License</dt>
              <dd className="min-w-0 break-words">
                {item.license && item.licenseUrl ? (
                  <a href={item.licenseUrl} className={link}>
                    {item.license}
                  </a>
                ) : (
                  (item.license ?? "Not confirmed")
                )}
                {!item.license && item.licenseUrl ? (
                  <a
                    href={item.licenseUrl}
                    className={`block text-xs text-muted-foreground hover:text-foreground ${link}`}
                  >
                    Read its license file
                  </a>
                ) : null}
              </dd>
              <dt className="text-muted-foreground">Folder</dt>
              <dd className="min-w-0 break-words">
                <a href={item.url} className={link}>
                  {item.path}
                </a>
              </dd>
              {item.syncedAt ? (
                <>
                  <dt className="text-muted-foreground">Synced</dt>
                  <dd>
                    <time
                      dateTime={item.syncedAt.toISOString()}
                      title={formatDateTime(item.syncedAt)}
                    >
                      {formatRelativeTime(item.syncedAt, now)}
                    </time>
                  </dd>
                </>
              ) : null}
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}

function CatalogItemSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      role="status"
      aria-label="Loading skill"
    >
      <Skeleton className="h-4 w-40" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
  );
}
