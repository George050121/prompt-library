// Libraries as the app shows them, shared by the server and the browser. A
// library is someone's own or a workspace's; see src/lib/library/scope.ts.

import type { FolderOption } from "@/lib/folder-tree";

/** A workspace, as a prompt, folder, category or tag shows it. */
export type WorkspaceRef = { id: string; name: string };

/**
 * A library something can be moved to, for Move to… and drag and drop: the
 * user's own, or a workspace they're in, with its folders and who's in it.
 */
export type LibraryChoice = {
  /** The workspace, or null for the user's own library. */
  workspaceId: string | null;
  /** "Your library", or the workspace's name. */
  name: string;
  /** How many people are in the workspace, the user too. 1 for their own. */
  memberCount: number;
  /**
   * The other people in the workspace, by name, the first few of them. Empty
   * for the user's own library.
   */
  otherMembers: string[];
  /** Its folders with their paths, in tree order. */
  folders: FolderOption[];
};

/** The name of the user's own library, wherever it's listed with workspaces. */
export const OWN_LIBRARY_NAME = "Your library";
