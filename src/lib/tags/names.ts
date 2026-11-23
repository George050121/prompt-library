import { z } from "zod";

// Tag names, shared by the tag input and the server. Tags are short labels
// shown as "#name", so names are kept tidy: no leading "#", lowercase, and
// spaces become hyphens ("Quick win" is saved as "quick-win"). That also makes
// names unique per user regardless of case.

export const TAG_LIMITS = { name: 30 } as const;

/** The name a tag is saved under. Empty if nothing usable is left. */
export function normalizeTagName(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, "")
    .trim()
    .replace(/[\s,]+/g, "-")
    .toLowerCase();
}

export const tagNameSchema = z
  .string()
  .transform(normalizeTagName)
  .pipe(
    z
      .string()
      .min(1, "Give the tag a name.")
      .max(
        TAG_LIMITS.name,
        `Tag names can be up to ${TAG_LIMITS.name} characters.`,
      ),
  );
