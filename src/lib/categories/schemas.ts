import { z } from "zod";

import { CATEGORY_COLORS } from "@/lib/category-colors";
import { workspaceIdSchema } from "@/lib/library/schemas";

// Validation for category input, shared by the server actions and the
// sidebar, so both show the same messages.

export const CATEGORY_LIMITS = { name: 50 } as const;

// Runs of spaces, tabs and line breaks become one space.
export const categoryNameSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "Give the category a name.")
      .max(
        CATEGORY_LIMITS.name,
        `Category names can be up to ${CATEGORY_LIMITS.name} characters.`,
      ),
  );

const categoryColor = z.enum(CATEGORY_COLORS, "Pick one of the colors.");

export const createCategorySchema = z.object({
  name: categoryNameSchema,
  // Leave out to get a color no other category has yet.
  color: categoryColor.optional(),
  // A workspace to add it to. Leave out for the user's own categories.
  workspaceId: workspaceIdSchema,
});

// Send only what changes: `{ name }` to rename, `{ color }` to recolor.
export const updateCategorySchema = z
  .object({
    name: categoryNameSchema.optional(),
    color: categoryColor.optional(),
  })
  .refine(
    (input) => input.name !== undefined || input.color !== undefined,
    "Change the name or the color.",
  );

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
