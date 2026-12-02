import "server-only";

import { prisma } from "@/lib/db";
import { folderOptions } from "@/lib/folder-tree";

import { visibleTo } from "./scope";
import { type LibraryChoice, OWN_LIBRARY_NAME } from "./types";

/** How many of a workspace's other members a choice names. */
export const MEMBERS_NAMED = 3;

/**
 * Every library the user can move prompts and folders to: their own first,
 * then their workspaces by name, each with its folders and who's in it.
 */
export async function listLibraries(userId: string): Promise<LibraryChoice[]> {
  const [memberships, folders] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { userId },
      select: {
        workspace: {
          select: {
            id: true,
            name: true,
            _count: { select: { members: true } },
            // The first to join, so the names don't change as people join.
            members: {
              where: {
                userId: { not: userId },
                user: { AND: [{ name: { not: null } }, { name: { not: "" } }] },
              },
              orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
              take: MEMBERS_NAMED,
              select: { user: { select: { name: true } } },
            },
          },
        },
      },
    }),
    prisma.folder.findMany({
      where: visibleTo(userId),
      select: {
        id: true,
        name: true,
        parentId: true,
        sortOrder: true,
        workspaceId: true,
      },
    }),
  ]);

  const foldersIn = (workspaceId: string | null) =>
    folderOptions(
      folders.filter((folder) => folder.workspaceId === workspaceId),
    );

  const workspaces = memberships
    .map(({ workspace }) => workspace)
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
        a.name.localeCompare(b.name),
    );
  return [
    {
      workspaceId: null,
      name: OWN_LIBRARY_NAME,
      memberCount: 1,
      otherMembers: [],
      folders: foldersIn(null),
    },
    ...workspaces.map((workspace) => ({
      workspaceId: workspace.id,
      name: workspace.name,
      memberCount: workspace._count.members,
      otherMembers: workspace.members.flatMap(({ user }) =>
        user.name ? [user.name] : [],
      ),
      folders: foldersIn(workspace.id),
    })),
  ];
}
