import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  availableName,
  buildFolderTree,
  compareFolders,
  descendantIds,
  type FolderCrumb,
  folderDepth,
  type FolderNode,
  type FolderRow,
  findFolderPath,
  sameFolderName,
  subtreeHeight,
  treeIds,
} from "@/lib/folder-tree";
import { relocatedPromptSelect, relocatePrompts } from "@/lib/library/relocate";
import {
  type Library,
  libraryFor,
  libraryOf,
  librarySelect,
  librarySql,
  lockLibraries,
  sameLibrary,
  visibleTo,
} from "@/lib/library/scope";
import type { WorkspaceRef } from "@/lib/library/types";

import {
  type CreateFolderInput,
  FOLDER_LIMITS,
  type FolderDeleteOption,
  type MoveFolderInput,
  type MoveFolderToLibraryInput,
} from "./schemas";

// Data access for folders. Like the prompt service, every function takes the
// signed-in user's ID and only touches folders they can see: their own
// library's and their workspaces' (see src/lib/library/scope.ts). Any other
// folder is simply "not found". A folder's subfolders and prompts are always
// in its library; moving a folder to another library is in
// src/lib/library/move.ts.

export class FolderNotFoundError extends Error {
  constructor() {
    super("Folder not found.");
    this.name = "FolderNotFoundError";
  }
}

/**
 * A change the folder rules don't allow, such as a name that's taken or a move
 * into the folder's own subfolder. `field` is the input it's about.
 */
export class FolderRuleError extends Error {
  constructor(
    readonly field: "name" | "parentId",
    message: string,
  ) {
    super(message);
    this.name = "FolderRuleError";
  }
}

export type FolderDTO = FolderRow;

const folderSelect = {
  id: true,
  name: true,
  parentId: true,
  sortOrder: true,
} satisfies Prisma.FolderSelect;

type Tx = Prisma.TransactionClient;

/**
 * Runs `change` in a transaction with all of a library's folders loaded. It
 * first takes a lock for the library's folders, so changes to them happen
 * one at a time: two moves can't both pass the loop check and then make a
 * loop together, and two creates can't both find a name free.
 */
async function changeFolders<T>(
  library: Library,
  change: (tx: Tx, folders: FolderRow[]) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await lockLibraries(tx, "folders", library);
    const folders = await tx.folder.findMany({
      where: library,
      select: folderSelect,
    });
    return change(tx, folders);
  });
}

/**
 * The library of a folder the user can see, or null. If the folder moves to
 * another library before changeFolders takes the lock, it isn't among the
 * folders loaded there, so it's "not found" then.
 */
async function libraryOfFolder(
  userId: string,
  id: string,
): Promise<Library | null> {
  const folder = await prisma.folder.findFirst({
    where: { id, ...visibleTo(userId) },
    select: librarySelect,
  });
  return folder ? libraryOf(folder) : null;
}

/** Like libraryOfFolder, but throws FolderNotFoundError. */
async function requireFolderLibrary(
  userId: string,
  id: string,
): Promise<Library> {
  const library = await libraryOfFolder(userId, id);
  if (!library) throw new FolderNotFoundError();
  return library;
}

function findFolder(folders: FolderRow[], id: string): FolderRow {
  const folder = folders.find((candidate) => candidate.id === id);
  if (!folder) throw new FolderNotFoundError();
  return folder;
}

/** Checks that a parent folder exists. Null is the top level. */
function findParent(
  folders: FolderRow[],
  parentId: string | null,
): FolderRow | null {
  if (parentId === null) return null;
  const parent = folders.find((candidate) => candidate.id === parentId);
  if (!parent) {
    throw new FolderRuleError("parentId", "That folder doesn't exist.");
  }
  return parent;
}

const siblingsIn = (folders: FolderRow[], parentId: string | null) =>
  folders.filter((folder) => folder.parentId === parentId).sort(compareFolders);

function assertNameFree(
  folders: FolderRow[],
  {
    name,
    parentId,
    exceptId,
    field,
  }: {
    name: string;
    parentId: string | null;
    exceptId?: string;
    field: FolderRuleError["field"];
  },
) {
  const taken = siblingsIn(folders, parentId).some(
    (folder) => folder.id !== exceptId && sameFolderName(folder.name, name),
  );
  if (!taken) return;
  const parent = findParent(folders, parentId);
  throw new FolderRuleError(
    field,
    parent
      ? `“${parent.name}” already has a folder called “${name}”.`
      : `There’s already a folder called “${name}” at the top level.`,
  );
}

function assertDepthAllowed(depth: number, field: FolderRuleError["field"]) {
  if (depth > FOLDER_LIMITS.depth) {
    throw new FolderRuleError(
      field,
      `Folders can only nest ${FOLDER_LIMITS.depth} levels deep.`,
    );
  }
}

/**
 * Saves the order of a parent's folders as 0, 1, 2… and puts them all in that
 * parent. Only writes the folders that change.
 */
async function saveOrder(
  tx: Tx,
  parentId: string | null,
  ordered: FolderRow[],
  names: Map<string, string> = new Map(),
) {
  for (const [sortOrder, folder] of ordered.entries()) {
    const name = names.get(folder.id) ?? folder.name;
    if (
      folder.parentId === parentId &&
      folder.sortOrder === sortOrder &&
      folder.name === name
    ) {
      continue;
    }
    await tx.folder.update({
      where: { id: folder.id },
      data: { parentId, sortOrder, name },
    });
  }
}

/** A folder the user can see, or null. */
export async function getFolder(
  userId: string,
  id: string,
): Promise<FolderDTO | null> {
  return prisma.folder.findFirst({
    where: { id, ...visibleTo(userId) },
    select: folderSelect,
  });
}

/**
 * Creates a folder at the end of its parent's folders. It goes in its parent
 * folder's library; at the top level, in the workspace `workspaceId` names,
 * or the user's own library. Throws WorkspaceNotFoundError for a workspace
 * the user isn't in.
 */
export async function createFolder(
  userId: string,
  input: CreateFolderInput,
): Promise<FolderDTO> {
  const parentId = input.parentId ?? null;
  let library: Library;
  if (parentId === null) {
    library = await libraryFor(userId, input.workspaceId);
  } else {
    const parentLibrary = await libraryOfFolder(userId, parentId);
    if (
      !parentLibrary ||
      (input.workspaceId != null &&
        parentLibrary.workspaceId !== input.workspaceId)
    ) {
      throw new FolderRuleError("parentId", "That folder doesn't exist.");
    }
    library = parentLibrary;
  }
  return changeFolders(library, async (tx, folders) => {
    findParent(folders, parentId);
    const depth = parentId ? folderDepth(folders, parentId) + 1 : 1;
    assertDepthAllowed(depth, "parentId");
    assertNameFree(folders, { name: input.name, parentId, field: "name" });

    const last = siblingsIn(folders, parentId).at(-1);
    return tx.folder.create({
      data: {
        ...library,
        createdById: userId,
        name: input.name,
        parentId,
        sortOrder: last ? last.sortOrder + 1 : 0,
      },
      select: folderSelect,
    });
  });
}

/** Renames a folder. Changing only the case of its name is allowed. */
export async function renameFolder(
  userId: string,
  id: string,
  name: string,
): Promise<FolderDTO> {
  const library = await requireFolderLibrary(userId, id);
  return changeFolders(library, async (tx, folders) => {
    const folder = findFolder(folders, id);
    assertNameFree(folders, {
      name,
      parentId: folder.parentId,
      exceptId: id,
      field: "name",
    });
    if (folder.name === name) return folder;
    return tx.folder.update({
      where: { id },
      data: { name },
      select: folderSelect,
    });
  });
}

/**
 * Moves a folder, with its prompts and subfolders, into another folder or to
 * the top level, at `position` among its new siblings (last if left out). With
 * the same parent and a position, it reorders the folder among its siblings.
 * A folder can't move into itself or one of its own subfolders. The parent
 * must be in the folder's library: moveFolderToLibrary moves a folder to
 * another one.
 */
export async function moveFolder(
  userId: string,
  id: string,
  { parentId, position }: MoveFolderInput,
): Promise<FolderDTO> {
  const library = await requireFolderLibrary(userId, id);
  return changeFolders(library, async (tx, folders) => {
    const folder = findFolder(folders, id);
    findParent(folders, parentId);
    const sameParent = parentId === folder.parentId;
    if (sameParent && position === undefined) return folder;

    if (
      parentId !== null &&
      (parentId === id || descendantIds(folders, id).includes(parentId))
    ) {
      throw new FolderRuleError(
        "parentId",
        "A folder can’t go inside itself or one of its own subfolders.",
      );
    }
    if (!sameParent) {
      const parentDepth = parentId ? folderDepth(folders, parentId) : 0;
      assertDepthAllowed(parentDepth + subtreeHeight(folders, id), "parentId");
      assertNameFree(folders, {
        name: folder.name,
        parentId,
        field: "parentId",
      });
    }

    const siblings = siblingsIn(folders, parentId).filter(
      (sibling) => sibling.id !== id,
    );
    const index = Math.min(position ?? siblings.length, siblings.length);
    siblings.splice(index, 0, folder);
    await saveOrder(tx, parentId, siblings);
    return { ...folder, parentId, sortOrder: index };
  });
}

/**
 * Moves a folder, with its subfolders and every prompt in them (the trash
 * too), to another library: into a workspace, which shares them with its
 * members, or back to the user's own library (`workspaceId` null). It goes
 * last in the folder `parentId` there, or at the top level with null. The
 * folders keep their shape and the prompts their versions; the prompts'
 * categories and tags become the library's with the same names (see
 * relocatePrompts). Within one library it's an ordinary move. Throws
 * WorkspaceNotFoundError for a workspace the user isn't in.
 */
export async function moveFolderToLibrary(
  userId: string,
  id: string,
  { workspaceId, parentId }: MoveFolderToLibraryInput,
): Promise<FolderDTO> {
  const source = await requireFolderLibrary(userId, id);
  const target = await libraryFor(userId, workspaceId);
  if (sameLibrary(source, target)) return moveFolder(userId, id, { parentId });

  return prisma.$transaction(
    async (tx) => {
      // Folders first, then categories: see lockLibraries.
      await lockLibraries(tx, "folders", source, target);
      await lockLibraries(tx, "categories", target);
      // Again with the locks held: the user may have left a workspace, or
      // the folder moved, in the meantime.
      await libraryFor(userId, workspaceId, tx);
      const folders = await tx.folder.findMany({
        where: { ...source, ...visibleTo(userId) },
        select: folderSelect,
      });
      const folder = findFolder(folders, id);
      const targetFolders = await tx.folder.findMany({
        where: target,
        select: folderSelect,
      });
      findParent(targetFolders, parentId);
      const parentDepth = parentId ? folderDepth(targetFolders, parentId) : 0;
      assertDepthAllowed(parentDepth + subtreeHeight(folders, id), "parentId");
      assertNameFree(targetFolders, {
        name: folder.name,
        parentId,
        field: "parentId",
      });

      const last = siblingsIn(targetFolders, parentId).at(-1);
      const sortOrder = last ? last.sortOrder + 1 : 0;
      const subfolders = descendantIds(folders, id);
      await tx.folder.update({
        where: { id },
        data: { ...target, parentId, sortOrder },
      });
      await tx.folder.updateMany({
        where: { id: { in: subfolders } },
        data: target,
      });
      const prompts = await tx.prompt.findMany({
        where: { folderId: { in: [id, ...subfolders] } },
        select: relocatedPromptSelect,
      });
      await relocatePrompts(tx, userId, prompts, target);
      return { ...folder, parentId, sortOrder };
    },
    { timeout: 60_000 },
  );
}

/** What deleting a folder did with its contents. */
export type DeleteFolderResult = {
  contents: FolderDeleteOption;
  /** Subfolders moved to the parent ("move") or deleted ("trash"). */
  subfolders: number;
  /**
   * Prompts moved to the parent ("move") or to the trash ("trash"). Prompts
   * already in the trash aren't counted.
   */
  prompts: number;
};

/**
 * Deletes a folder. With "move", its prompts and subfolders go to its parent
 * folder (or the top level) where the folder was, and a subfolder whose name
 * is taken there gets a number added: "Emails (2)". With "trash", every prompt
 * in the folder and its subfolders moves to the trash and the subfolders are
 * deleted too.
 */
export async function deleteFolder(
  userId: string,
  id: string,
  contents: FolderDeleteOption,
): Promise<DeleteFolderResult> {
  const library = await requireFolderLibrary(userId, id);
  return changeFolders(library, async (tx, folders) => {
    const folder = findFolder(folders, id);
    // Like moving a prompt to the trash, neither option counts as editing the
    // prompts, so both use raw SQL to leave updatedAt alone (see the prompt
    // service).
    if (contents === "trash") {
      const ids = [id, ...descendantIds(folders, id)];
      const prompts = await tx.$executeRaw`
        UPDATE "Prompt" SET "deletedAt" = now() AT TIME ZONE 'UTC'
        WHERE ${librarySql(library)} AND "deletedAt" IS NULL
          AND "folderId" IN (${Prisma.join(ids)})`;
      // One statement, so the parent links are only checked once the whole
      // branch is gone. The trashed prompts end up in no folder.
      await tx.folder.deleteMany({ where: { ...library, id: { in: ids } } });
      return { contents, subfolders: ids.length - 1, prompts };
    }

    const parentId = folder.parentId;
    const children = siblingsIn(folders, id);
    const others = siblingsIn(folders, parentId).filter(
      (sibling) => sibling.id !== id,
    );
    const taken = others.map((sibling) => sibling.name);
    const names = new Map<string, string>();
    for (const child of children) {
      const name = availableName(child.name, taken, FOLDER_LIMITS.name);
      taken.push(name);
      names.set(child.id, name);
    }

    // The folder is still there while its subfolders move up, and a subfolder
    // may have its name. Give it a name nothing else can have until it's gone.
    await tx.folder.update({ where: { id }, data: { name: id } });
    const index = others.findIndex(
      (sibling) => compareFolders(folder, sibling) < 0,
    );
    others.splice(index < 0 ? others.length : index, 0, ...children);
    await saveOrder(tx, parentId, others, names);

    // Prompts in the trash move too, so a restored prompt comes back to the
    // parent folder. Only the ones that aren't in the trash are counted.
    const [moved] = await tx.$queryRaw<{ prompts: number }[]>`
      WITH moved AS (
        UPDATE "Prompt" SET "folderId" = ${parentId}
        WHERE ${librarySql(library)} AND "folderId" = ${id}
        RETURNING "deletedAt"
      )
      SELECT count(*)::int AS "prompts" FROM moved WHERE "deletedAt" IS NULL`;
    await tx.folder.delete({ where: { id } });
    return {
      contents,
      subfolders: children.length,
      prompts: moved?.prompts ?? 0,
    };
  });
}

/**
 * A library's folders as a nested tree for the sidebar, each with the number
 * of prompts in it (not counting the trash): the user's own, or a
 * workspace's they're in. Throws WorkspaceNotFoundError otherwise.
 */
export async function getFolderTree(
  userId: string,
  workspaceId: string | null = null,
): Promise<FolderNode[]> {
  return folderTreeOf(await libraryFor(userId, workspaceId));
}

/** A library's folder tree. One query. */
async function folderTreeOf(library: Library): Promise<FolderNode[]> {
  const rows = await prisma.folder.findMany({
    where: library,
    select: {
      ...folderSelect,
      _count: { select: { prompts: { where: { deletedAt: null } } } },
    },
  });
  return buildFolderTree(
    rows.map(({ _count, ...folder }) => ({
      ...folder,
      promptCount: _count.prompts,
    })),
  );
}

/** What a folder's page shows above its prompts. */
export type FolderDetails = {
  /** The folder, with its subfolders and prompt counts. */
  folder: FolderNode;
  /** The folder and its parents, top level first, for the breadcrumb. */
  trail: FolderCrumb[];
  /** The folder and every folder inside it, for "include subfolders". */
  ids: string[];
  /** The workspace the folder is in, or null for the user's own library. */
  workspaceId: string | null;
  /** The same workspace, with its name to show. */
  workspace: WorkspaceRef | null;
};

/** A folder's details for its page, or null if the user can't see it. */
export async function getFolderDetails(
  userId: string,
  id: string,
): Promise<FolderDetails | null> {
  const library = await libraryOfFolder(userId, id);
  if (!library) return null;
  const [tree, workspace] = await Promise.all([
    folderTreeOf(library),
    library.workspaceId === null
      ? null
      : prisma.workspace.findUnique({
          where: { id: library.workspaceId },
          select: { id: true, name: true },
        }),
  ]);
  const path = findFolderPath(tree, id);
  const folder = path.at(-1);
  if (!folder) return null;
  return {
    folder,
    trail: path.map((node) => ({ id: node.id, name: node.name })),
    ids: treeIds([folder]),
    workspaceId: library.workspaceId,
    workspace,
  };
}

/**
 * How many of a library's prompts aren't in any folder, leaving out the
 * trash. Throws WorkspaceNotFoundError for a workspace the user isn't in.
 */
export async function countUnfiledPrompts(
  userId: string,
  workspaceId: string | null = null,
): Promise<number> {
  const library = await libraryFor(userId, workspaceId);
  return prisma.prompt.count({
    where: { ...library, folderId: null, deletedAt: null },
  });
}
