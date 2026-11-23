// Helpers for the folder tree. Folders nest through parentId; these work on a
// user's whole list of folders, which is small enough to load at once.

export type FolderRow = {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
};

/** A folder with its full path, such as "Work / Emails", for pickers. */
export type FolderOption = { id: string; path: string };

/** One step in a breadcrumb. */
export type FolderCrumb = { id: string; name: string };

/** A folder in the sidebar tree, with its subfolders in order. */
export type FolderNode = {
  id: string;
  name: string;
  parentId: string | null;
  /** Prompts directly in this folder, leaving out subfolders and the trash. */
  promptCount: number;
  children: FolderNode[];
};

type FolderLink = Pick<FolderRow, "id" | "parentId">;

// Folders can't nest in a loop, but the helpers stop at this depth anyway
// rather than run forever on bad data.
const MAX_DEPTH = 20;

/** Sibling order: by sort order, then by name. */
export function compareFolders(a: FolderRow, b: FolderRow): number {
  return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
}

/** Each folder's subfolders in order, keyed by parent ID (null for the top level). */
function childrenByParent<T extends FolderRow>(folders: T[]) {
  const ids = new Set(folders.map((folder) => folder.id));
  const children = new Map<string | null, T[]>();
  for (const folder of folders) {
    // A parent that isn't in the list (it shouldn't happen) puts the folder at the top.
    const parentId =
      folder.parentId && ids.has(folder.parentId) ? folder.parentId : null;
    const siblings = children.get(parentId);
    if (siblings) siblings.push(folder);
    else children.set(parentId, [folder]);
  }
  for (const siblings of children.values()) siblings.sort(compareFolders);
  return children;
}

/**
 * Folders in tree order (parents first, then their children by sort order and
 * name), each with its full path.
 */
export function folderOptions(folders: FolderRow[]): FolderOption[] {
  const children = childrenByParent(folders);
  const options: FolderOption[] = [];
  const visit = (parentId: string | null, prefix: string, depth: number) => {
    if (depth > MAX_DEPTH) return;
    for (const folder of children.get(parentId) ?? []) {
      const path = prefix ? `${prefix} / ${folder.name}` : folder.name;
      options.push({ id: folder.id, path });
      visit(folder.id, path, depth + 1);
    }
  };
  visit(null, "", 0);
  return options;
}

/** The nested folder tree for the sidebar, from flat rows. */
export function buildFolderTree(
  folders: (FolderRow & { promptCount: number })[],
): FolderNode[] {
  const children = childrenByParent(folders);
  const build = (parentId: string | null, depth: number): FolderNode[] =>
    depth > MAX_DEPTH
      ? []
      : (children.get(parentId) ?? []).map((folder) => ({
          id: folder.id,
          name: folder.name,
          parentId,
          promptCount: folder.promptCount,
          children: build(folder.id, depth + 1),
        }));
  return build(null, 0);
}

/**
 * The folders from the top level down to the one with this ID, such as Work,
 * then Emails. Empty if it isn't in the tree.
 */
export function findFolderPath(tree: FolderNode[], id: string): FolderNode[] {
  for (const node of tree) {
    if (node.id === id) return [node];
    const path = findFolderPath(node.children, id);
    if (path.length > 0) return [node, ...path];
  }
  return [];
}

/** Folders in tree order with their full paths, from a nested tree. */
export function treeOptions(tree: FolderNode[], prefix = ""): FolderOption[] {
  return tree.flatMap((node) => {
    const path = prefix ? `${prefix} / ${node.name}` : node.name;
    return [{ id: node.id, path }, ...treeOptions(node.children, path)];
  });
}

/** The IDs of these folders and every folder inside them. */
export function treeIds(nodes: FolderNode[]): string[] {
  return nodes.flatMap((node) => [node.id, ...treeIds(node.children)]);
}

/** A folder and its parents, from the top level down: Work, then Emails. */
export function folderTrail(
  folders: Omit<FolderRow, "sortOrder">[],
  folderId: string,
): FolderCrumb[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const trail: FolderCrumb[] = [];
  let current = byId.get(folderId);
  while (current && trail.length <= MAX_DEPTH) {
    trail.unshift({ id: current.id, name: current.name });
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return trail;
}

/** A folder's subfolders, their subfolders and so on, parents first. */
export function descendantIds(
  folders: FolderLink[],
  folderId: string,
): string[] {
  const ids: string[] = [];
  const seen = new Set([folderId]);
  for (let index = -1; index < ids.length; index++) {
    const parentId = index < 0 ? folderId : ids[index];
    for (const folder of folders) {
      if (folder.parentId === parentId && !seen.has(folder.id)) {
        seen.add(folder.id);
        ids.push(folder.id);
      }
    }
  }
  return ids;
}

/** How deep a folder sits: 1 at the top level, 2 inside a top-level folder, and so on. */
export function folderDepth(folders: FolderLink[], folderId: string): number {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  let depth = 0;
  let current = byId.get(folderId);
  while (current && depth <= MAX_DEPTH) {
    depth++;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return depth;
}

/** How many levels a folder and its subfolders take up: 1 if it has none. */
export function subtreeHeight(folders: FolderLink[], folderId: string): number {
  const height = (id: string, depth: number): number =>
    depth > MAX_DEPTH
      ? 0
      : 1 +
        Math.max(
          0,
          ...folders
            .filter((folder) => folder.parentId === id)
            .map((folder) => height(folder.id, depth + 1)),
        );
  return height(folderId, 0);
}

/** Whether two folder names count as the same: case doesn't matter. */
export function sameFolderName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * The name, or the name with a number added ("Emails (2)") if it's taken,
 * kept within `maxLength` characters.
 */
export function availableName(
  name: string,
  taken: string[],
  maxLength: number,
): string {
  const isTaken = (candidate: string) =>
    taken.some((other) => sameFolderName(other, candidate));
  if (!isTaken(name)) return name;
  for (let number = 2; ; number++) {
    const suffix = ` (${number})`;
    const base = name.slice(0, maxLength - suffix.length).trimEnd();
    const candidate = `${base}${suffix}`;
    if (!isTaken(candidate)) return candidate;
  }
}
