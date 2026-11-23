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

// Folders can't nest in a loop, but the helpers stop at this depth anyway
// rather than run forever on bad data.
const MAX_DEPTH = 20;

/**
 * Folders in tree order (parents first, then their children by sort order and
 * name), each with its full path.
 */
export function folderOptions(folders: FolderRow[]): FolderOption[] {
  const ids = new Set(folders.map((folder) => folder.id));
  const children = new Map<string | null, FolderRow[]>();
  for (const folder of folders) {
    // A parent that isn't in the list (it shouldn't happen) puts the folder at the top.
    const parentId =
      folder.parentId && ids.has(folder.parentId) ? folder.parentId : null;
    children.set(parentId, [...(children.get(parentId) ?? []), folder]);
  }

  const options: FolderOption[] = [];
  const visit = (parentId: string | null, prefix: string, depth: number) => {
    if (depth > MAX_DEPTH) return;
    const siblings = [...(children.get(parentId) ?? [])].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
    );
    for (const folder of siblings) {
      const path = prefix ? `${prefix} / ${folder.name}` : folder.name;
      options.push({ id: folder.id, path });
      visit(folder.id, path, depth + 1);
    }
  };
  visit(null, "", 0);
  return options;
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
