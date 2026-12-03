// Seed script: fills one user's library with the sample data in seed-data.ts.
// Runs with `npm run db:seed`, and automatically after `npm run db:reset`.
//
// Whose library:
//   - SEED_USER_EMAIL, if set (that user must exist: sign in once first)
//   - otherwise the only user in the database (you, after signing in locally)
//   - otherwise a new "Demo User" (a fresh database, for example in CI)
//
// Safe to run again: records have stable IDs and are only created if missing,
// so a second run adds nothing and never overwrites your edits. Existing
// categories, tags and folders with the same names are reused.
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";

import { PrismaClient } from "../src/generated/prisma/client";
import { categories, folders, prompts, tags } from "./seed-data";

config({ path: [".env.local", ".env"], quiet: true });

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const DEMO_USER_EMAIL = "demo@prompt-library.test";
const DAY_MS = 24 * 60 * 60 * 1000;
const now = Date.now();
const daysAgo = (days: number) => new Date(now - days * DAY_MS);

async function resolveSeedUser() {
  const email = process.env.SEED_USER_EMAIL?.trim();
  if (email) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new Error(
        `No user with SEED_USER_EMAIL=${email}. Sign in once so the account exists, or unset it to seed a demo user.`,
      );
    }
    return user;
  }

  const users = await prisma.user.findMany({
    take: 2,
    orderBy: { createdAt: "asc" },
  });
  if (users.length > 1) {
    throw new Error(
      "More than one user exists. Set SEED_USER_EMAIL to choose whose library to seed.",
    );
  }
  if (users.length === 1) return users[0]!;

  return prisma.user.create({
    data: { email: DEMO_USER_EMAIL, name: "Demo User", emailVerified: true },
  });
}

async function libraryCounts(ownerId: string) {
  const [
    active,
    trashed,
    folderCount,
    categoryCount,
    tagCount,
    versionCount,
    runCount,
  ] = await Promise.all([
    prisma.prompt.count({ where: { ownerId, deletedAt: null } }),
    prisma.prompt.count({ where: { ownerId, deletedAt: { not: null } } }),
    prisma.folder.count({ where: { ownerId } }),
    prisma.category.count({ where: { ownerId } }),
    prisma.tag.count({ where: { ownerId } }),
    prisma.promptVersion.count({ where: { prompt: { ownerId } } }),
    prisma.optimizationRun.count({ where: { ownerId } }),
  ]);
  return {
    active,
    trashed,
    folderCount,
    categoryCount,
    tagCount,
    versionCount,
    runCount,
  };
}

async function main() {
  const user = await resolveSeedUser();
  const ownerId = user.id;
  const seedId = (kind: string, key: string) =>
    `seed-${ownerId}-${kind}-${key}`;
  const before = await libraryCounts(ownerId);

  console.log(
    `Seeding the library of ${user.name ?? "a user"} <${user.email}>…`,
  );

  // Categories and tags: reuse an existing one with the same name.
  const categoryIds = new Map<string, string>();
  for (const [index, category] of categories.entries()) {
    const row = await prisma.category.upsert({
      where: { ownerId_name: { ownerId, name: category.name } },
      update: {},
      create: {
        id: seedId("category", category.name),
        ownerId,
        name: category.name,
        color: category.color,
        sortOrder: index,
      },
    });
    categoryIds.set(category.name, row.id);
  }

  const tagIds = new Map<string, string>();
  for (const name of tags) {
    const row = await prisma.tag.upsert({
      where: { ownerId_name: { ownerId, name } },
      update: {},
      create: { id: seedId("tag", name), ownerId, name },
    });
    tagIds.set(name, row.id);
  }

  // Folders: find by name within the same parent, otherwise create.
  const folderIds = new Map<string, string>();
  for (const [index, folder] of folders.entries()) {
    const parentId = folder.parent ? folderIds.get(folder.parent) : null;
    if (parentId === undefined) {
      throw new Error(
        `Folder "${folder.key}" is listed before its parent "${folder.parent}".`,
      );
    }
    const existing = await prisma.folder.findFirst({
      where: { ownerId, parentId, name: folder.name },
    });
    const row =
      existing ??
      (await prisma.folder.create({
        data: {
          id: seedId("folder", folder.key),
          ownerId,
          parentId,
          name: folder.name,
          sortOrder: index,
        },
      }));
    folderIds.set(folder.key, row.id);
  }

  // Prompts, their versions, tags and optimization runs.
  for (const prompt of prompts) {
    const current = prompt.versions.at(-1);
    const first = prompt.versions[0];
    if (!current || !first)
      throw new Error(`Prompt "${prompt.key}" has no versions.`);

    const promptId = seedId("prompt", prompt.key);
    await prisma.prompt.upsert({
      where: { id: promptId },
      update: {},
      create: {
        id: promptId,
        ownerId,
        title: current.title ?? prompt.title,
        body: current.body,
        description: prompt.description,
        folderId: prompt.folder ? folderIds.get(prompt.folder) : null,
        categoryId: prompt.category ? categoryIds.get(prompt.category) : null,
        createdById: ownerId,
        ...(prompt.favorite && {
          favorites: { create: { userId: ownerId } },
        }),
        usageCount: prompt.usageCount ?? 0,
        lastUsedAt:
          prompt.lastUsedDaysAgo === undefined
            ? null
            : daysAgo(prompt.lastUsedDaysAgo),
        deletedAt:
          prompt.deletedDaysAgo === undefined
            ? null
            : daysAgo(prompt.deletedDaysAgo),
        createdAt: daysAgo(first.daysAgo),
        updatedAt: daysAgo(current.daysAgo),
      },
    });

    const versionIds = new Map<number, string>();
    for (const [index, version] of prompt.versions.entries()) {
      const number = index + 1;
      const row = await prisma.promptVersion.upsert({
        where: { promptId_version: { promptId, version: number } },
        update: {},
        create: {
          id: seedId("version", `${prompt.key}-v${number}`),
          promptId,
          version: number,
          title: version.title ?? prompt.title,
          body: version.body,
          source: version.source ?? "MANUAL",
          note: version.note,
          authorId: ownerId,
          createdAt: daysAgo(version.daysAgo),
        },
      });
      versionIds.set(number, row.id);
    }

    for (const name of prompt.tags) {
      const tagId = tagIds.get(name);
      if (!tagId)
        throw new Error(`Prompt "${prompt.key}" uses unknown tag "${name}".`);
      await prisma.promptTag.upsert({
        where: { promptId_tagId: { promptId, tagId } },
        update: {},
        create: { promptId, tagId },
      });
    }

    for (const run of prompt.optimizations ?? []) {
      const inputVersionId = versionIds.get(run.inputVersion);
      if (!inputVersionId) {
        throw new Error(
          `Optimization "${run.key}" points at a missing version.`,
        );
      }
      await prisma.optimizationRun.upsert({
        where: { id: seedId("optimization", run.key) },
        update: {},
        create: {
          id: seedId("optimization", run.key),
          ownerId,
          promptId,
          inputVersionId,
          resultVersionId: run.resultVersion
            ? versionIds.get(run.resultVersion)
            : null,
          goal: run.goal,
          optimizedBody: run.optimizedBody,
          summary: run.summary,
          changes: run.changes,
          model: "claude-opus-5-5",
          inputTokens: 380,
          outputTokens: 260,
          status: run.status,
          createdAt: daysAgo(run.daysAgo),
          updatedAt: daysAgo(run.daysAgo),
        },
      });
    }
  }

  const after = await libraryCounts(ownerId);
  const added = after.active + after.trashed - (before.active + before.trashed);
  console.log(
    [
      `Done. ${added === 0 ? "Nothing new to add." : `Added ${added} prompts.`}`,
      `Library now has ${after.active} prompts (+${after.trashed} in the trash), ${after.versionCount} versions,`,
      `${after.folderCount} folders, ${after.categoryCount} categories, ${after.tagCount} tags and ${after.runCount} optimization runs.`,
    ].join("\n"),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
