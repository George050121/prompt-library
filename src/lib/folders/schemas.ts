import { z } from "zod";

// Validation for folder input, shared by the server actions and the folder UI
// (PRO-18), so both show the same messages.

export const FOLDER_LIMITS = {
  name: 100,
  /** How many levels folders can nest: a top-level folder is level 1. */
  depth: 10,
} as const;

const id = z.string().trim().min(1);

// Runs of spaces, tabs and line breaks become one space.
export const folderNameSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "Give the folder a name.")
      .max(
        FOLDER_LIMITS.name,
        `Folder names can be up to ${FOLDER_LIMITS.name} characters.`,
      ),
  );

export const createFolderSchema = z.object({
  name: folderNameSchema,
  // The folder to create it in. Leave out, or null, for the top level.
  parentId: id.nullable().optional(),
});

export const renameFolderSchema = z.object({ name: folderNameSchema });

export const moveFolderSchema = z.object({
  // The new parent folder, or null for the top level.
  parentId: id.nullable(),
  // Where it goes among its new siblings, counting from 0. Leave out to put it
  // last, or to leave it where it is if the parent doesn't change.
  position: z.number().int().min(0).optional(),
});

// What happens to a deleted folder's contents. "move" puts its prompts and
// subfolders in its parent folder (or the top level); "trash" moves every
// prompt in it and its subfolders to the trash, and deletes the subfolders.
export const FOLDER_DELETE_OPTIONS = ["move", "trash"] as const;
export type FolderDeleteOption = (typeof FOLDER_DELETE_OPTIONS)[number];

export const deleteFolderSchema = z.object({
  contents: z.enum(FOLDER_DELETE_OPTIONS).default("move"),
});

export type CreateFolderInput = z.infer<typeof createFolderSchema>;
export type MoveFolderInput = z.infer<typeof moveFolderSchema>;
