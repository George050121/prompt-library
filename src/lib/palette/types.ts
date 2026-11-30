// What the command palette's search returns. Shared by the route and the
// palette.

export type PalettePrompt = {
  id: string;
  title: string;
  /** The text, so the palette can copy it right away. */
  body: string;
  /** The name of the folder it's in. */
  folder: string | null;
};

export type PaletteResults = {
  prompts: PalettePrompt[];
  /** Folders with their full path, such as "Work / Emails". */
  folders: { id: string; path: string }[];
};
