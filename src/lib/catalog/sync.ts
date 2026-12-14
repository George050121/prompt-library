import "server-only";

import { prisma } from "@/lib/db";

import {
  buildItems,
  type CatalogItemData,
  unapprovedLicenseFiles,
} from "./build";
import {
  BadTokenError,
  type Fetch,
  GitHubError,
  readSource,
  RepoGoneError,
  type RepoSnapshot,
} from "./github";
import { CATALOG_SOURCES, type CatalogSourceConfig } from "./sources";
import { readVideos, sameVideos } from "./videos";

// The daily sync for Discover (PRO-57): reads every source in the catalog
// file from GitHub and brings the catalog tables up to date. Run by Vercel
// Cron (src/app/api/cron/sync-catalog) and by `npm run catalog:sync`.
//
// - A source that fails keeps its items as they were, and records why. The
//   other sources are still synced. But if its repo is gone (deleted, made
//   private or blocked), it's hidden, with its items, and their copies are
//   dropped.
// - A source is shown once it has synced, and items a source no longer has
//   are hidden. Both come back if they reappear.
// - Sources taken out of the catalog file are hidden, with their items.
// - Only what changed is written, so running it twice changes nothing.
// - License files that haven't been reviewed in the catalog file are listed
//   in a warning, with the SHA to approve them by. Their skills stay links.

export type SourceReport =
  | { key: string; ok: true; items: number; copied: number; hidden: number }
  | { key: string; ok: false; error: string };

export type SyncReport = {
  ok: boolean;
  sources: SourceReport[];
  /**
   * Problems that didn't stop the sync, such as a token GitHub turned down
   * or license files that need review.
   */
  warnings: string[];
};

const MAX_ERROR = 500;
// License files listed by name in one warning; the rest are counted.
const MAX_LISTED_FILES = 10;

export async function syncCatalog({
  sources = CATALOG_SOURCES,
  fetch = globalThis.fetch,
  token = process.env.GITHUB_TOKEN?.trim() || undefined,
  now = () => new Date(),
  onError = (error) => console.error("Catalog sync:", error),
}: {
  sources?: CatalogSourceConfig[];
  fetch?: Fetch;
  token?: string;
  now?: () => Date;
  /** Told of each error that isn't GitHub's, such as a database problem. */
  onError?: (error: unknown) => void;
} = {}): Promise<SyncReport> {
  const warnings: string[] = [];
  // A token pasted with a stray character can't be sent at all.
  if (token !== undefined && !/^[\x21-\x7E]+$/.test(token)) {
    warnings.push(
      "GITHUB_TOKEN has characters a token can't have, so the sync ran without it.",
    );
    token = undefined;
  }
  const read = async (source: CatalogSourceConfig) => {
    try {
      return await readSource(source, { fetch, token });
    } catch (error) {
      if (!(error instanceof BadTokenError)) throw error;
      // Carry on without it, at GitHub's lower limit, and say so.
      warnings.push(`${error.message} The sync ran without it.`);
      token = undefined;
      return readSource(source, { fetch });
    }
  };

  const reports: SourceReport[] = [];
  // One at a time: the catalog is small, and it keeps GitHub's limits clear.
  for (const source of sources) {
    try {
      reports.push(
        await syncSource(source, read, now, (warning) =>
          warnings.push(warning),
        ),
      );
    } catch (error) {
      // Not GitHub's doing, so a bug or the database. Record it and go on.
      onError(error);
      const message = `Couldn't save this source: ${error instanceof Error ? error.message : String(error)}`;
      reports.push({ key: source.key, ok: false, error: message });
      await prisma.catalogSource
        .update({
          where: { key: source.key },
          data: { lastError: message.slice(0, MAX_ERROR) },
        })
        .catch(() => {});
    }
  }
  await hideRemovedSources(
    sources.map((source) => source.key),
    now(),
  );
  return {
    ok: reports.every((report) => report.ok),
    sources: reports,
    warnings,
  };
}

async function syncSource(
  source: CatalogSourceConfig,
  read: (source: CatalogSourceConfig) => Promise<RepoSnapshot>,
  clock: () => Date,
  warn: (warning: string) => void,
): Promise<SourceReport> {
  await prisma.catalogSource.upsert({
    where: { key: source.key },
    // Hidden until it has synced, so a new source never shows up empty.
    create: { key: source.key, repo: source.repo, hiddenAt: clock() },
    // Its repo changes only with its items, when a sync works.
    update: {},
  });

  let items: CatalogItemData[];
  let snapshot: RepoSnapshot;
  try {
    snapshot = await read(source);
    items = buildItems(source, snapshot);
  } catch (error) {
    if (!(error instanceof GitHubError)) throw error;
    await prisma.$transaction([
      prisma.catalogSource.update({
        where: { key: source.key },
        data: { lastError: error.message.slice(0, MAX_ERROR) },
      }),
      // Its links lead nowhere now, and what was copied may not be ours to
      // show. They come back if the repo does.
      ...(error instanceof RepoGoneError
        ? [
            prisma.catalogSource.updateMany({
              where: { key: source.key, hiddenAt: null },
              data: { hiddenAt: clock() },
            }),
            prisma.catalogItem.updateMany({
              where: { sourceKey: source.key, hiddenAt: null },
              data: { hiddenAt: clock() },
            }),
            prisma.catalogItem.updateMany({
              where: { sourceKey: source.key, content: { not: null } },
              data: { content: null },
            }),
          ]
        : []),
    ]);
    return { key: source.key, ok: false, error: error.message };
  }

  const now = clock();
  const hidden = await prisma.$transaction(
    async (tx) => {
      await tx.catalogSource.update({
        where: { key: source.key },
        data: {
          repo: source.repo,
          stars: snapshot.stars,
          license: snapshot.license,
          pushedAt: snapshot.pushedAt,
          syncedAt: now,
          lastError: null,
          hiddenAt: null,
        },
      });

      const existing = new Map(
        (
          await tx.catalogItem.findMany({ where: { sourceKey: source.key } })
        ).map((item) => [item.path, item]),
      );
      for (const item of items) {
        const current = existing.get(item.path);
        if (!current) {
          await tx.catalogItem.create({
            data: { ...item, sourceKey: source.key },
          });
        } else if (current.hiddenAt || changed(current, item)) {
          await tx.catalogItem.update({
            where: { id: current.id },
            data: { ...item, hiddenAt: null },
          });
        }
      }

      const paths = items.map((item) => item.path);
      const { count } = await tx.catalogItem.updateMany({
        where: {
          sourceKey: source.key,
          hiddenAt: null,
          path: { notIn: paths },
        },
        data: { hiddenAt: now },
      });
      return count;
    },
    // A first sync writes every item, one by one.
    { timeout: 30_000 },
  );

  const unapproved = unapprovedLicenseFiles(source, snapshot);
  if (unapproved.length > 0) {
    const listed = unapproved
      .slice(0, MAX_LISTED_FILES)
      .map((file) =>
        file.symlink
          ? `${file.path} (a symbolic link, which can't be approved)`
          : `${file.path} (${file.sha})`,
      );
    const more = unapproved.length - listed.length;
    warn(
      `${source.key}: ${unapproved.length === 1 ? "a license file needs" : `${unapproved.length} license files need`} review before the skills they cover can be copied: ${listed.join(", ")}${more > 0 ? `, and ${more} more` : ""}. Approve them in src/lib/catalog/sources.ts.`,
    );
  }

  return {
    key: source.key,
    ok: true,
    items: items.length,
    copied: items.filter((item) => item.content !== null).length,
    hidden,
  };
}

function changed(
  current: Omit<CatalogItemData, "videos"> & { videos: unknown },
  next: CatalogItemData,
): boolean {
  return (
    current.name !== next.name ||
    current.description !== next.description ||
    current.content !== next.content ||
    current.license !== next.license ||
    current.url !== next.url ||
    current.licenseUrl !== next.licenseUrl ||
    current.tags.join("\n") !== next.tags.join("\n") ||
    // Postgres keeps JSON's keys in an order of its own, so compare videos.
    !sameVideos(readVideos(current.videos), next.videos)
  );
}

async function hideRemovedSources(keys: string[], now: Date) {
  await prisma.$transaction([
    prisma.catalogItem.updateMany({
      where: { sourceKey: { notIn: keys }, hiddenAt: null },
      data: { hiddenAt: now },
    }),
    prisma.catalogSource.updateMany({
      where: { key: { notIn: keys }, hiddenAt: null },
      data: { hiddenAt: now },
    }),
  ]);
}
