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

import {
  type CreateFolderInput,
  FOLDER_LIMITS,
  type FolderDeleteOption,
  type MoveFolderInput,
} from "./schemas";

// Data access for folders. Like the prompt service, every function takes the
// owner's user ID and only touches that user's folders, so another user's
// folder is simply "not found".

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
 * Runs `change` in a transaction with all of the owner's folders loaded. It
 * first takes a lock for the owner's folders, so changes to one user's folders
 * happen one at a time: two moves can't both pass the loop check and then make
 * a loop together, and two creates can't both find a name free.
 */
async function changeFolders<T>(
  ownerId: string,
  change: (tx: Tx, folders: FolderRow[]) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`folders:${ownerId}`}, 0))`;
    const folders = await tx.folder.findMany({
      where: { ownerId },
      select: folderSelect,
    });
    return change(tx, folders);
  });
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

/** One of the owner's folders, or null if it doesn't exist or isn't theirs. */
export async function getFolder(
  ownerId: string,
  id: string,
): Promise<FolderDTO | null> {
  return prisma.folder.findFirst({
    where: { id, ownerId },
    select: folderSelect,
  });
}

/** Creates a folder at the end of its parent's folders. */
export async function createFolder(
  ownerId: string,
  input: CreateFolderInput,
): Promise<FolderDTO> {
  const parentId = input.parentId ?? null;
  return changeFolders(ownerId, async (tx, folders) => {
    findParent(folders, parentId);
    const depth = parentId ? folderDepth(folders, parentId) + 1 : 1;
    assertDepthAllowed(depth, "parentId");
    assertNameFree(folders, { name: input.name, parentId, field: "name" });

    const last = siblingsIn(folders, parentId).at(-1);
    return tx.folder.create({
      data: {
        ownerId,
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
  ownerId: string,
  id: string,
  name: string,
): Promise<FolderDTO> {
  return changeFolders(ownerId, async (tx, folders) => {
    const folder = findFolder(folders, id);
    assertNameFree(folders, {
      name,
      parentId: folder.parentId,
      exceptId: id,
      field: "name",
    });
    if (folder.name === name) return folder;
    return tx.folder.update({
      where: { id, ownerId },
      data: { name },
      select: folderSelect,
    });
  });
}

/**
 * Moves a folder, with its prompts and subfolders, into another folder or to
 * the top level, at `position` among its new siblings (last if left out). With
 * the same parent and a position, it reorders the folder among its siblings.
 * A folder can't move into itself or one of its own subfolders.
 */
export async function moveFolder(
  ownerId: string,
  id: string,
  { parentId, position }: MoveFolderInput,
): Promise<FolderDTO> {
  return changeFolders(ownerId, async (tx, folders) => {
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
  ownerId: string,
  id: string,
  contents: FolderDeleteOption,
): Promise<DeleteFolderResult> {
  return changeFolders(ownerId, async (tx, folders) => {
    const folder = findFolder(folders, id);
    // Like moving a prompt to the trash, neither option counts as editing the
    // prompts, so both use raw SQL to leave updatedAt alone (see the prompt
    // service).
    if (contents === "trash") {
      const ids = [id, ...descendantIds(folders, id)];
      const prompts = await tx.$executeRaw`
        UPDATE "Prompt" SET "deletedAt" = now() AT TIME ZONE 'UTC'
        WHERE "ownerId" = ${ownerId} AND "deletedAt" IS NULL
          AND "folderId" IN (${Prisma.join(ids)})`;
      // One statement, so the parent links are only checked once the whole
      // branch is gone. The trashed prompts end up in no folder.
      await tx.folder.deleteMany({ where: { ownerId, id: { in: ids } } });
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
        WHERE "ownerId" = ${ownerId} AND "folderId" = ${id}
        RETURNING "deletedAt"
      )
      SELECT count(*)::int AS "prompts" FROM moved WHERE "deletedAt" IS NULL`;
    await tx.folder.delete({ where: { id, ownerId } });
    return {
      contents,
      subfolders: children.length,
      prompts: moved?.prompts ?? 0,
    };
  });
}

/**
 * The owner's folders as a nested tree for the sidebar, each with the number
 * of prompts in it (not counting the trash). One query.
 */
export async function getFolderTree(ownerId: string): Promise<FolderNode[]> {
  const rows = await prisma.folder.findMany({
    where: { ownerId },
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
};

/** A folder's details for its page, or null if it isn't the owner's. One query. */
export async function getFolderDetails(
  ownerId: string,
  id: string,
): Promise<FolderDetails | null> {
  const path = findFolderPath(await getFolderTree(ownerId), id);
  const folder = path.at(-1);
  if (!folder) return null;
  return {
    folder,
    trail: path.map((node) => ({ id: node.id, name: node.name })),
    ids: treeIds([folder]),
  };
}

/** How many of the owner's prompts aren't in any folder, leaving out the trash. */
export async function countUnfiledPrompts(ownerId: string): Promise<number> {
  return prisma.prompt.count({
    where: { ownerId, folderId: null, deletedAt: null },
  });
}
