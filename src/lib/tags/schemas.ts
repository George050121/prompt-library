import { z } from "zod";

import { tagNameSchema } from "./names";

// Validation for changes made on the tags page.

export const renameTagSchema = z.object({ name: tagNameSchema });

export const mergeTagsSchema = z.object({
  // The tag the prompts end up with. The other one is deleted.
  targetId: z.string().trim().min(1, "Choose a tag to merge into."),
});
