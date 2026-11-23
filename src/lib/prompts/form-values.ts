import type { CreatePromptInput, UpdatePromptInput } from "./schemas";
import type { PromptDTO } from "./service";

// The prompt form's values and the helpers that turn them into action input.
// Plain functions with no React or server code, shared by the form and tests.

/** What the form edits. Selects use "" for "none". */
export type PromptFormValues = {
  title: string;
  body: string;
  description: string;
  folderId: string;
  categoryId: string;
  tagIds: string[];
  /** "What changed", saved on the version a save creates. */
  note: string;
};

export type FolderOption = { id: string; path: string };
export type CategoryOption = { id: string; name: string; color: string };
export type TagOption = { id: string; name: string };

/** The folders, categories and tags a prompt can be filed under. */
export type PromptFormOptions = {
  folders: FolderOption[];
  categories: CategoryOption[];
  tags: TagOption[];
};

export const emptyFormValues: PromptFormValues = {
  title: "",
  body: "",
  description: "",
  folderId: "",
  categoryId: "",
  tagIds: [],
  note: "",
};

export function toFormValues(prompt: PromptDTO): PromptFormValues {
  return {
    title: prompt.title,
    body: prompt.body,
    description: prompt.description ?? "",
    folderId: prompt.folder?.id ?? "",
    categoryId: prompt.category?.id ?? "",
    tagIds: prompt.tags.map((tag) => tag.id),
    note: "",
  };
}

const orNull = (id: string) => (id === "" ? null : id);

/** Input for createPromptAction. The schema trims text and turns "" into null. */
export function toCreateInput(values: PromptFormValues): CreatePromptInput {
  return {
    title: values.title,
    body: values.body,
    description: values.description,
    folderId: orNull(values.folderId),
    categoryId: orNull(values.categoryId),
    tagIds: values.tagIds,
    note: values.note,
  };
}

const sameTags = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** True when saving would save a new version: the title or prompt text changed. */
export function changesContent(
  initial: PromptFormValues,
  values: PromptFormValues,
): boolean {
  return initial.title !== values.title || initial.body !== values.body;
}

/**
 * Input for updatePromptAction with only the fields that changed, so a save
 * doesn't overwrite fields someone changed elsewhere in the meantime. The note
 * is sent only with a new version, since that's where it's stored.
 */
export function toUpdateInput(
  initial: PromptFormValues,
  values: PromptFormValues,
): UpdatePromptInput {
  const input: UpdatePromptInput = {};
  if (values.title !== initial.title) input.title = values.title;
  if (values.body !== initial.body) input.body = values.body;
  if (values.description !== initial.description)
    input.description = values.description;
  if (values.folderId !== initial.folderId)
    input.folderId = orNull(values.folderId);
  if (values.categoryId !== initial.categoryId)
    input.categoryId = orNull(values.categoryId);
  if (!sameTags(values.tagIds, initial.tagIds)) input.tagIds = values.tagIds;
  if (changesContent(initial, values) && values.note.trim() !== "")
    input.note = values.note;
  return input;
}

/** True when any field other than the note differs, so there's something to save. */
export function hasChanges(
  initial: PromptFormValues,
  values: PromptFormValues,
): boolean {
  return Object.keys(toUpdateInput(initial, values)).some(
    (key) => key !== "note",
  );
}

/**
 * A rough token count for display: about 4 characters per token for English.
 * Real counts depend on the model and the text.
 */
export function estimateTokens(text: string): number {
  return text.trim() === "" ? 0 : Math.ceil(text.length / 4);
}

/**
 * Folders in tree order (parents first, then their children by sort order and
 * name), each with its full path such as "Work / Emails".
 */
export function folderOptions(
  folders: {
    id: string;
    name: string;
    parentId: string | null;
    sortOrder: number;
  }[],
): FolderOption[] {
  const children = new Map<string | null, typeof folders>();
  for (const folder of folders) {
    // A parent that isn't in the list (it shouldn't happen) puts the folder at the top.
    const parentId =
      folder.parentId && folders.some((f) => f.id === folder.parentId)
        ? folder.parentId
        : null;
    children.set(parentId, [...(children.get(parentId) ?? []), folder]);
  }

  const options: FolderOption[] = [];
  const visit = (parentId: string | null, prefix: string, depth: number) => {
    // Folders can't nest in a loop, but stop anyway rather than recurse forever.
    if (depth > 20) return;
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
