import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { nextColor } from "@/lib/categories/service";
import { prisma } from "@/lib/db";
import {
  availableName,
  descendantIds,
  folderDepth,
  folderOptions,
  type FolderRow,
} from "@/lib/folder-tree";
import {
  type Library,
  libraryFor,
  libraryOf,
  librarySelect,
  lockLibraries,
  ownLibrary,
  visibleTo,
} from "@/lib/library/scope";
import { PROMPT_LIMITS } from "@/lib/prompts/schemas";
import { addVersion, PromptNotFoundError } from "@/lib/prompts/service";

import {
  type DuplicateOption,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  type ExportedPrompt,
  type FolderPath,
  folderPathKey,
  IMPORT_NOTE,
  type ImportBundle,
  importBundleSchema,
  type ImportPreview,
  type ImportPrompt,
  type ImportResult,
  type LibraryFile,
} from "./format";

// Exporting a library to a file and importing one. Like the other services,
// every function takes the signed-in user's ID and only touches a library
// they can see: their own, or a workspace's they're in (see
// src/lib/library/scope.ts). Favorites in a file are the user's own.

type Db = Prisma.TransactionClient;

/** Each folder's path of names from the top level. */
function folderPaths(folders: FolderRow[]): Map<string, FolderPath> {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const paths = new Map<string, FolderPath>();
  const pathOf = (id: string, depth = 0): FolderPath => {
    const known = paths.get(id);
    if (known) return known;
    const folder = byId.get(id)!;
    const parent =
      folder.parentId && byId.has(folder.parentId) && depth < 20
        ? pathOf(folder.parentId, depth + 1)
        : [];
    const path = [...parent, folder.name];
    paths.set(id, path);
    return path;
  };
  for (const folder of folders) pathOf(folder.id);
  return paths;
}

const folderSelect = {
  id: true,
  name: true,
  parentId: true,
  sortOrder: true,
} satisfies Prisma.FolderSelect;

/**
 * A library as a file: every folder, category and tag, and every prompt not
 * in the trash. The library is the user's own, or the workspace's that
 * `workspaceId` names (throws WorkspaceNotFoundError if they aren't in it).
 * With `folderId`, only that folder and its subfolders, in whichever library
 * it's in, with the categories and tags their prompts use; their paths then
 * start at that folder. Null if the user can't see the folder.
 */
export async function exportLibrary(
  userId: string,
  {
    folderId,
    workspaceId = null,
  }: { folderId?: string; workspaceId?: string | null } = {},
  now = new Date(),
): Promise<LibraryFile | null> {
  let library: Library;
  if (folderId === undefined) {
    library = await libraryFor(userId, workspaceId);
  } else {
    const folder = await prisma.folder.findFirst({
      where: { id: folderId, ...visibleTo(userId) },
      select: librarySelect,
    });
    if (!folder) return null;
    library = libraryOf(folder);
  }
  const [folders, categories, tags] = await Promise.all([
    prisma.folder.findMany({ where: library, select: folderSelect }),
    prisma.category.findMany({
      where: library,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { name: true, color: true },
    }),
    prisma.tag.findMany({
      where: library,
      orderBy: { name: "asc" },
      select: { name: true },
    }),
  ]);

  let included: Set<string> | null = null;
  let above = 0; // levels above the exported folder, left out of paths
  if (folderId !== undefined) {
    if (!folders.some((folder) => folder.id === folderId)) return null;
    included = new Set([folderId, ...descendantIds(folders, folderId)]);
    above = folderDepth(folders, folderId) - 1;
  }

  const paths = folderPaths(folders);
  const pathOf = (id: string | null) =>
    id === null ? null : (paths.get(id)?.slice(above) ?? null);

  const rows = await prisma.prompt.findMany({
    where: {
      ...library,
      deletedAt: null,
      ...(included ? { folderId: { in: [...included] } } : {}),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      title: true,
      body: true,
      description: true,
      folderId: true,
      favorites: { where: { userId }, select: { userId: true } },
      createdAt: true,
      updatedAt: true,
      category: { select: { name: true } },
      tags: {
        select: { tag: { select: { name: true } } },
        orderBy: { tag: { name: "asc" } },
      },
    },
  });
  const prompts: ExportedPrompt[] = rows.map((row) => ({
    title: row.title,
    body: row.body,
    description: row.description,
    folder: pathOf(row.folderId),
    category: row.category?.name ?? null,
    tags: row.tags.map(({ tag }) => tag.name),
    isFavorite: row.favorites.length > 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));

  // A folder's export only has the categories and tags its prompts use.
  const usedCategories = new Set(prompts.map((prompt) => prompt.category));
  const usedTags = new Set(prompts.flatMap((prompt) => prompt.tags));

  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    folders: folderOptions(folders)
      .filter(({ id }) => !included || included.has(id))
      .map(({ id }) => pathOf(id)!),
    categories: included
      ? categories.filter((category) => usedCategories.has(category.name))
      : categories,
    tags: tags
      .map((tag) => tag.name)
      .filter((name) => !included || usedTags.has(name)),
    prompts,
  };
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

type ExistingPrompt = {
  id: string;
  title: string;
  folderId: string | null;
  updatedAt: Date;
};

/** What a library has, for planning an import. */
type Contents = {
  folders: FolderRow[];
  categories: { id: string; name: string; color: string; sortOrder: number }[];
  tags: { id: string; name: string }[];
  prompts: ExistingPrompt[];
};

// One query at a time: in a transaction they share a connection.
async function loadLibrary(db: Db, library: Library): Promise<Contents> {
  const folders = await db.folder.findMany({
    where: library,
    select: folderSelect,
  });
  const categories = await db.category.findMany({
    where: library,
    select: { id: true, name: true, color: true, sortOrder: true },
  });
  const tags = await db.tag.findMany({
    where: library,
    select: { id: true, name: true },
  });
  const prompts = await db.prompt.findMany({
    where: { ...library, deletedAt: null },
    select: { id: true, title: true, folderId: true, updatedAt: true },
  });
  return { folders, categories, tags, prompts };
}

/** Prompts with the same title in the same folder; case doesn't matter. */
const titleKey = (folderId: string | null, title: string) =>
  `${folderId ?? ""}\u0000${title.toLowerCase()}`;

/** What an import would add to a library, worked out before changing it. */
type Plan = {
  /** Folders the library has already, by path key. */
  folderIds: Map<string, string>;
  /** Folders to create, parents first. */
  newFolders: FolderPath[];
  categoryIds: Map<string, string>;
  newCategories: { name: string; color?: string }[];
  newTags: string[];
  /** Prompts that have a title already in their folder, by index. */
  duplicates: Map<number, ExistingPrompt>;
};

function plan(library: Contents, bundle: ImportBundle): Plan {
  const paths = folderPaths(library.folders);
  const folderIds = new Map(
    [...paths].map(([id, path]) => [folderPathKey(path), id]),
  );
  const newFolders: FolderPath[] = [];
  const wanted = new Set<string>();
  const want = (path: FolderPath) => {
    for (let depth = 1; depth <= path.length; depth++) {
      const prefix = path.slice(0, depth);
      const key = folderPathKey(prefix);
      if (wanted.has(key)) continue;
      wanted.add(key);
      if (!folderIds.has(key)) newFolders.push(prefix);
    }
  };
  for (const path of bundle.folders) want(path);
  for (const prompt of bundle.prompts) if (prompt.folder) want(prompt.folder);

  const categoryIds = new Map(
    library.categories.map((category) => [
      category.name.toLowerCase(),
      category.id,
    ]),
  );
  const newCategories: Plan["newCategories"] = [];
  const seen = new Set(categoryIds.keys());
  const category = (name: string, color?: string) => {
    if (seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    newCategories.push({ name, color });
  };
  for (const { name, color } of bundle.categories) category(name, color);
  for (const prompt of bundle.prompts) {
    if (prompt.category) category(prompt.category);
  }

  const tagNames = new Set(library.tags.map((tag) => tag.name));
  const newTags = [
    ...new Set([
      ...bundle.tags,
      ...bundle.prompts.flatMap((prompt) => prompt.tags ?? []),
    ]),
  ].filter((name) => !tagNames.has(name));

  // Each prompt in the library is matched once, most recently updated first,
  // so importing a library into itself matches every prompt to itself.
  const byTitle = new Map<string, ExistingPrompt[]>();
  for (const prompt of [...library.prompts].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
  )) {
    const key = titleKey(prompt.folderId, prompt.title);
    const same = byTitle.get(key);
    if (same) same.push(prompt);
    else byTitle.set(key, [prompt]);
  }
  const duplicates = new Map<number, ExistingPrompt>();
  bundle.prompts.forEach((prompt, index) => {
    const folderId = prompt.folder
      ? folderIds.get(folderPathKey(prompt.folder))
      : null;
    // A folder the import creates has no prompts yet.
    if (folderId === undefined) return;
    const match = byTitle.get(titleKey(folderId, prompt.title))?.shift();
    if (match) duplicates.set(index, match);
  });

  return {
    folderIds,
    newFolders,
    categoryIds,
    newCategories,
    newTags,
    duplicates,
  };
}

/**
 * What importing into a library would do, without changing anything. The
 * library is the user's own, or a workspace's they're in; otherwise it
 * throws WorkspaceNotFoundError.
 */
export async function previewImport(
  userId: string,
  bundle: ImportBundle,
  workspaceId: string | null = null,
): Promise<ImportPreview> {
  const library = await libraryFor(userId, workspaceId);
  const result = plan(await loadLibrary(prisma, library), bundle);
  return {
    duplicates: [...result.duplicates].map(([index, prompt]) => ({
      index,
      title: prompt.title,
    })),
    newFolders: result.newFolders,
    newCategories: result.newCategories.map((category) => category.name),
    newTags: result.newTags,
  };
}

/** A date from the file, but not in the future. */
function pastDate(value: string | undefined, now: Date): Date | undefined {
  if (value === undefined) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : new Date(Math.min(time, +now));
}

/**
 * Replaces a prompt's text and the details the import gives. Saves a version
 * if the title or text change, as the editor does, with `userId`, the person
 * importing, as its author. A favorite in the file is `userId`'s own. Returns
 * whether anything changed.
 */
async function replacePrompt(
  tx: Db,
  userId: string,
  id: string,
  prompt: ImportPrompt,
  refs: { categoryId?: string | null; tagIds?: string[] },
  now: Date,
): Promise<boolean> {
  const current = await tx.prompt.findUniqueOrThrow({
    where: { id },
    select: {
      title: true,
      body: true,
      description: true,
      categoryId: true,
      favorites: { where: { userId }, select: { userId: true } },
      tags: { select: { tagId: true } },
    },
  });
  const data: Prisma.PromptUncheckedUpdateInput = {};
  if (prompt.title !== current.title) data.title = prompt.title;
  if (prompt.body !== current.body) data.body = prompt.body;
  const description = prompt.description;
  if (description !== undefined && description !== current.description) {
    data.description = description;
  }
  if (refs.categoryId !== undefined && refs.categoryId !== current.categoryId) {
    data.categoryId = refs.categoryId;
  }
  const favoriteChanged =
    prompt.isFavorite !== undefined &&
    prompt.isFavorite !== current.favorites.length > 0;
  const had = new Set(current.tags.map((tag) => tag.tagId));
  const tagsChanged =
    refs.tagIds !== undefined &&
    (refs.tagIds.length !== had.size ||
      refs.tagIds.some((tagId) => !had.has(tagId)));
  if (Object.keys(data).length === 0 && !tagsChanged && !favoriteChanged) {
    return false;
  }

  if (data.title !== undefined || data.body !== undefined) {
    await addVersion(tx, id, {
      title: prompt.title,
      body: prompt.body,
      source: "MANUAL",
      note: IMPORT_NOTE,
      authorId: userId,
    });
  }
  if (favoriteChanged) {
    if (prompt.isFavorite) {
      await tx.promptFavorite.create({ data: { userId, promptId: id } });
    } else {
      await tx.promptFavorite.deleteMany({ where: { userId, promptId: id } });
    }
  }
  if (tagsChanged) {
    await tx.promptTag.deleteMany({ where: { promptId: id } });
    await tx.promptTag.createMany({
      data: refs.tagIds!.map((tagId) => ({ promptId: id, tagId })),
    });
  }
  await tx.prompt.update({ where: { id }, data: { ...data, updatedAt: now } });
  return true;
}

/**
 * Imports prompts, creating the folders, categories and tags they need.
 * Folders, categories and tags the library has already are used, matched by
 * name without case. A prompt whose title is already in its folder is
 * skipped, imported with a number added, or replaces that prompt. New
 * prompts keep the dates the file gives. All or nothing. The library is the
 * user's own, or a workspace's they're in; otherwise it throws
 * WorkspaceNotFoundError.
 */
export async function importLibrary(
  userId: string,
  bundle: ImportBundle,
  duplicates: DuplicateOption,
  now = new Date(),
  workspaceId: string | null = null,
): Promise<ImportResult> {
  return prisma.$transaction(
    async (tx) => {
      const target = await libraryFor(userId, workspaceId, tx);
      const { counts } = await importInto(
        tx,
        userId,
        target,
        bundle,
        duplicates,
        now,
      );
      return counts;
    },
    // Thousands of prompts take a while to write.
    { timeout: 120_000, maxWait: 10_000 },
  );
}

/**
 * importLibrary's work, inside its transaction, into `target`. New prompts'
 * first versions get `note`. Also returns the new prompts' IDs, in the
 * bundle's order.
 */
async function importInto(
  tx: Db,
  userId: string,
  target: Library,
  bundle: ImportBundle,
  duplicates: DuplicateOption,
  now: Date,
  note: string = IMPORT_NOTE,
): Promise<{ counts: ImportResult; createdIds: string[] }> {
  // The same locks the folder and category services take, so their
  // checks for names that are free still hold.
  await lockLibraries(tx, "folders", target);
  await lockLibraries(tx, "categories", target);
  const library = await loadLibrary(tx, target);
  const result = plan(library, bundle);

  const folderIds = new Map(result.folderIds);
  const lastOrder = new Map<string | null, number>();
  for (const folder of library.folders) {
    lastOrder.set(
      folder.parentId,
      Math.max(lastOrder.get(folder.parentId) ?? -1, folder.sortOrder),
    );
  }
  for (const path of result.newFolders) {
    const parentId =
      path.length > 1 ? folderIds.get(folderPathKey(path.slice(0, -1)))! : null;
    const sortOrder = (lastOrder.get(parentId) ?? -1) + 1;
    lastOrder.set(parentId, sortOrder);
    const { id } = await tx.folder.create({
      data: {
        ...target,
        createdById: userId,
        name: path.at(-1)!,
        parentId,
        sortOrder,
      },
      select: { id: true },
    });
    folderIds.set(folderPathKey(path), id);
  }

  const categoryIds = new Map(result.categoryIds);
  const colors = library.categories.map((category) => category.color);
  let categoryOrder = Math.max(
    -1,
    ...library.categories.map((category) => category.sortOrder),
  );
  for (const category of result.newCategories) {
    const color = category.color ?? nextColor(colors);
    colors.push(color);
    const { id } = await tx.category.create({
      data: {
        ...target,
        createdById: userId,
        name: category.name,
        color,
        sortOrder: ++categoryOrder,
      },
      select: { id: true },
    });
    categoryIds.set(category.name.toLowerCase(), id);
  }

  await tx.tag.createMany({
    data: result.newTags.map((name) => ({
      ...target,
      createdById: userId,
      name,
    })),
    skipDuplicates: true,
  });
  const tagIds = new Map(
    (
      await tx.tag.findMany({
        where: target,
        select: { id: true, name: true },
      })
    ).map((tag) => [tag.name, tag.id]),
  );

  // Titles in each folder, for numbering renamed prompts.
  const titles = new Map<string | null, string[]>();
  const titlesIn = (folderId: string | null) => {
    const list = titles.get(folderId) ?? [];
    titles.set(folderId, list);
    return list;
  };
  for (const prompt of library.prompts) {
    titlesIn(prompt.folderId).push(prompt.title);
  }

  const counts: ImportResult = {
    created: 0,
    renamed: 0,
    replaced: 0,
    unchanged: 0,
    skipped: 0,
    folders: result.newFolders.length,
    categories: result.newCategories.length,
    tags: result.newTags.length,
  };
  const createdIds: string[] = [];
  for (const [index, prompt] of bundle.prompts.entries()) {
    const folderId = prompt.folder
      ? folderIds.get(folderPathKey(prompt.folder))!
      : null;
    const categoryId =
      prompt.category === undefined
        ? undefined
        : prompt.category === null
          ? null
          : categoryIds.get(prompt.category.toLowerCase())!;
    const promptTagIds = prompt.tags?.map((name) => tagIds.get(name)!);
    const existing = result.duplicates.get(index);

    if (existing && duplicates === "skip") {
      counts.skipped++;
      continue;
    }
    if (existing && duplicates === "replace") {
      const changed = await replacePrompt(
        tx,
        userId,
        existing.id,
        prompt,
        { categoryId, tagIds: promptTagIds },
        now,
      );
      counts[changed ? "replaced" : "unchanged"]++;
      continue;
    }

    const taken = titlesIn(folderId);
    const title = existing
      ? availableName(prompt.title, taken, PROMPT_LIMITS.title)
      : prompt.title;
    if (existing) counts.renamed++;
    taken.push(title);

    const updatedAt = pastDate(prompt.updatedAt, now) ?? now;
    const created = pastDate(prompt.createdAt, now) ?? updatedAt;
    const { id } = await tx.prompt.create({
      data: {
        ...target,
        createdById: userId,
        title,
        body: prompt.body,
        description: prompt.description ?? null,
        folderId,
        categoryId: categoryId ?? null,
        ...(prompt.isFavorite && { favorites: { create: { userId } } }),
        createdAt: created < updatedAt ? created : updatedAt,
        updatedAt,
        versions: {
          create: {
            version: 1,
            title,
            body: prompt.body,
            source: "MANUAL",
            note,
            authorId: userId,
            createdAt: updatedAt,
          },
        },
        tags: {
          create: (promptTagIds ?? []).map((tagId) => ({ tagId })),
        },
      },
      select: { id: true },
    });
    createdIds.push(id);
    counts.created++;
  }
  return { counts, createdIds };
}

/**
 * Copies a prompt from one of the user's workspaces into their own library,
 * unfiled, as importing that one prompt would: its title, text, description,
 * category and tags. Its category and tags become the user's with the same
 * names, created if they don't have them (a new category keeps its color),
 * and a title they already have among their unfiled prompts gets a number.
 * The copy starts its own history, with a first version that says which
 * workspace it came from, and isn't linked to the original. Throws
 * PromptNotFoundError if the user can't see the prompt, it's in the trash,
 * or it isn't in a workspace. Returns the copy's ID.
 */
export async function copyToOwnLibrary(
  userId: string,
  promptId: string,
  now = new Date(),
): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const prompt = await tx.prompt.findFirst({
      where: {
        id: promptId,
        deletedAt: null,
        workspaceId: { not: null },
        ...visibleTo(userId),
      },
      select: {
        title: true,
        body: true,
        description: true,
        category: { select: { name: true, color: true } },
        tags: { select: { tag: { select: { name: true } } } },
        workspace: { select: { name: true } },
      },
    });
    if (!prompt?.workspace) throw new PromptNotFoundError();

    // The prompt passed these checks when it was saved.
    const bundle = importBundleSchema.parse({
      categories: prompt.category ? [prompt.category] : [],
      prompts: [
        {
          title: prompt.title,
          body: prompt.body,
          description: prompt.description,
          category: prompt.category?.name ?? null,
          tags: prompt.tags.map(({ tag }) => tag.name),
        },
      ],
    });
    const { createdIds } = await importInto(
      tx,
      userId,
      ownLibrary(userId),
      bundle,
      "rename",
      now,
      `Copied from ${prompt.workspace.name}`,
    );
    return createdIds[0]!;
  });
}

/**
 * Adds one prompt to the user's own library, unfiled, as importing it would:
 * a title they already have among their unfiled prompts gets a number, and
 * its first version gets `note`, such as where it came from. For copies of
 * things that aren't prompts, such as Discover's skills (PRO-58). `also`
 * runs in the same transaction, such as to record where it came from
 * (PRO-59). Throws a ZodError if the prompt breaks the import's limits.
 * Returns its ID.
 */
export async function addToOwnLibrary(
  userId: string,
  prompt: { title: string; body: string; description: string | null },
  note: string,
  now = new Date(),
  also?: (tx: Db) => Promise<unknown>,
): Promise<string> {
  const bundle = importBundleSchema.parse({ prompts: [prompt] });
  return prisma.$transaction(async (tx) => {
    const { createdIds } = await importInto(
      tx,
      userId,
      ownLibrary(userId),
      bundle,
      "rename",
      now,
      note,
    );
    await also?.(tx);
    return createdIds[0]!;
  });
}
