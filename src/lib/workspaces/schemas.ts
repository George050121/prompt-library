import { z } from "zod";

// Validation for workspace input, shared by the server actions and the forms,
// so both show the same messages.

export const WORKSPACE_LIMITS = { name: 50 } as const;

// Runs of spaces, tabs and line breaks become one space.
export const workspaceNameSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "Give the workspace a name.")
      .max(
        WORKSPACE_LIMITS.name,
        `Workspace names can be up to ${WORKSPACE_LIMITS.name} characters.`,
      ),
  );

export const workspaceInputSchema = z.object({ name: workspaceNameSchema });

export const WORKSPACE_ROLES = ["ADMIN", "MEMBER"] as const;
export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES, "Pick a role.");

export type WorkspaceInput = z.infer<typeof workspaceInputSchema>;
export type WorkspaceRoleName = (typeof WORKSPACE_ROLES)[number];

/** How a role is shown. */
export const ROLE_LABELS: Record<WorkspaceRoleName, string> = {
  ADMIN: "Admin",
  MEMBER: "Member",
};
