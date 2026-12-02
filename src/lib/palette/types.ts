// What the command palette's search returns. Shared by the route and the
// palette.

export type PalettePrompt = {
  id: string;
  title: string;
  /** The text, so the palette can copy it right away. */
  body: string;
  /** The name of the folder it's in. */
  folder: string | null;
  /** The name of the workspace it's in, or null for the user's own library. */
  workspace: string | null;
};

export type PaletteFolder = {
  id: string;
  /** Its full path, such as "Work / Emails". */
  path: string;
  /** The name of the workspace it's in, or null for the user's own library. */
  workspace: string | null;
};

export type PaletteResults = {
  prompts: PalettePrompt[];
  folders: PaletteFolder[];
};
