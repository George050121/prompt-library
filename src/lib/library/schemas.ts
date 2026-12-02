import { z } from "zod";

// Validation shared by everything that can go in a workspace's library.

/**
 * Which library something goes in: a workspace's ID, or null (or left out)
 * for the user's own. Whether the user is in the workspace is checked by the
 * service.
 */
export const workspaceIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .nullable()
  .optional();
