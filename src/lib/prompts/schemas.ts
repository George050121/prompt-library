import { z } from "zod";

import { workspaceIdSchema } from "@/lib/library/schemas";
import { MAX_SEARCH_LENGTH } from "@/lib/search";
import { tagNameSchema } from "@/lib/tags/names";

// Validation for prompt input. Shared by the server actions and, later, the
// prompt form (PRO-11), so both show the same messages.

export const PROMPT_LIMITS = {
  title: 200,
  body: 50_000,
  description: 1_000,
  note: 300,
  tags: 20,
} as const;

const id = z.string().trim().min(1);

const TOO_MANY_TAGS = `Use at most ${PROMPT_LIMITS.tags} tags.`;

// Optional text: trimmed, and an empty string is stored as null.
function optionalText(max: number, label: string) {
  return z
    .string()
    .trim()
    .max(
      max,
      `${label} must be ${max.toLocaleString("en-US")} characters or fewer.`,
    )
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional();
}

const promptFields = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the prompt a title.")
    .max(
      PROMPT_LIMITS.title,
      `Keep the title under ${PROMPT_LIMITS.title} characters.`,
    ),
  // Not trimmed: whitespace and line breaks are part of a prompt.
  body: z
    .string()
    .max(
      PROMPT_LIMITS.body,
      `The prompt must be ${PROMPT_LIMITS.body.toLocaleString("en-US")} characters or fewer.`,
    )
    .refine((value) => value.trim().length > 0, "The prompt can't be empty."),
  description: optionalText(PROMPT_LIMITS.description, "The description"),
  folderId: id.nullable().optional(),
  categoryId: id.nullable().optional(),
  tagIds: z
    .array(id)
    .max(PROMPT_LIMITS.tags, TOO_MANY_TAGS)
    .transform((ids) => [...new Set(ids)])
    .optional(),
  // Tags typed by name in the form that the user doesn't have yet. Saving the
  // prompt creates them.
  newTags: z
    .array(tagNameSchema)
    .max(PROMPT_LIMITS.tags, TOO_MANY_TAGS)
    .transform((names) => [...new Set(names)])
    .optional(),
  isFavorite: z.boolean().optional(),
});

/** A prompt's title, text and description, checked the same way for imports. */
export const promptTextSchema = promptFields.pick({
  title: true,
  body: true,
  description: true,
});

// A short "what changed" note, saved on the version a save creates.
const note = optionalText(PROMPT_LIMITS.note, "The note");

/** Existing and new tags together stay within the limit. */
function withinTagLimit(
  input: { tagIds?: string[]; newTags?: string[] },
  context: z.RefinementCtx,
) {
  if (
    (input.tagIds?.length ?? 0) + (input.newTags?.length ?? 0) >
    PROMPT_LIMITS.tags
  ) {
    context.addIssue({
      code: "custom",
      path: ["tagIds"],
      message: TOO_MANY_TAGS,
    });
  }
}

export const createPromptSchema = promptFields
  .extend({
    note,
    // A workspace to create it in. Leave out for the user's own library. With
    // a folder, the folder's library is used, and this must match it.
    workspaceId: workspaceIdSchema,
  })
  .superRefine(withinTagLimit);

// Every field is optional: send only what changes (for example `{ folderId }` to
// move a prompt, or `{ isFavorite }` to star it).
export const updatePromptSchema = promptFields
  .partial()
  .extend({
    note,
    // Set when saving Claude's suggestion from the editor, which accepts it.
    optimizationId: id.optional(),
  })
  .superRefine(withinTagLimit);

export type CreatePromptInput = z.infer<typeof createPromptSchema>;
export type UpdatePromptInput = z.infer<typeof updatePromptSchema>;

// Changes to several prompts at once. A page shows at most 100 prompts.
const promptIds = z
  .array(id)
  .min(1, "Select at least one prompt.")
  .max(100, "Select at most 100 prompts.")
  .transform((ids) => [...new Set(ids)]);

export const movePromptsSchema = z.object({
  ids: promptIds,
  // The folder to move them to, or null for no folder.
  folderId: id.nullable(),
});

// Moving prompts to another library: into a workspace, which shares them,
// or back to the user's own.
export const movePromptsToLibrarySchema = z.object({
  ids: promptIds,
  // The workspace to move them to, or null for the user's own library.
  workspaceId: id.nullable(),
  // A folder in that library, or null for none.
  folderId: id.nullable(),
});

export const setPromptsCategorySchema = z.object({
  ids: promptIds,
  // The category to set, or null for none.
  categoryId: id.nullable(),
});

export const addTagToPromptsSchema = z.object({ ids: promptIds, tagId: id });

export const promptIdsSchema = z.object({ ids: promptIds });

// Sorting, filtering and searching the library list. "most-used" and
// "recently-used" go by a prompt's uses: its copies, and later its test runs.
export const PROMPT_SORTS = [
  "updated",
  "created",
  "title",
  "most-used",
  "recently-used",
] as const;
export type PromptSort = (typeof PROMPT_SORTS)[number];

/** The sort for a user who hasn't chosen one. */
export const DEFAULT_PROMPT_SORT: PromptSort = "updated";

export const isPromptSort = (value: unknown): value is PromptSort =>
  PROMPT_SORTS.includes(value as PromptSort);

export const listPromptsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
  sort: z.enum(PROMPT_SORTS).default(DEFAULT_PROMPT_SORT),
  // A folder ID, or null for prompts that aren't in any folder.
  folderId: id.nullable().optional(),
  // Prompts in any of these folders: a folder and its subfolders.
  folderIds: z.array(id).max(1000).optional(),
  // A category ID, or null for prompts with no category.
  categoryId: id.nullable().optional(),
  // Prompts with any of these tags, or with all of them.
  tagIds: z.array(id).max(100).optional(),
  tagMatch: z.enum(["any", "all"]).default("any"),
  favoritesOnly: z.boolean().optional(),
  // Words to search for. Results come best match first, whatever the sort.
  search: z.string().trim().max(MAX_SEARCH_LENGTH).optional(),
});

export type ListPromptsInput = z.input<typeof listPromptsSchema>;
export type ListPromptsParams = z.output<typeof listPromptsSchema>;

// Field-level error messages, keyed by field name, ready for a form to show.
export type FieldErrors = Partial<Record<string, string[]>>;

export function fieldErrorsFrom(error: z.ZodError): FieldErrors {
  return z.flattenError(error).fieldErrors as FieldErrors;
}
