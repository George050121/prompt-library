// Libraries for tests of Move to… and drag and drop.

import type { FolderOption } from "@/lib/folder-tree";
import { type LibraryChoice, OWN_LIBRARY_NAME } from "@/lib/library/types";

/** The user's own library, with these folders. */
export function ownLibrary(folders: FolderOption[] = []): LibraryChoice {
  return {
    workspaceId: null,
    name: OWN_LIBRARY_NAME,
    memberCount: 1,
    otherMembers: [],
    folders,
  };
}

/** A workspace the user is in, with these folders and other members. */
export function workspaceLibrary(
  workspaceId: string,
  name: string,
  {
    folders = [],
    otherMembers = [],
    memberCount = otherMembers.length + 1,
  }: {
    folders?: FolderOption[];
    otherMembers?: string[];
    memberCount?: number;
  } = {},
): LibraryChoice {
  return { workspaceId, name, memberCount, otherMembers, folders };
}
