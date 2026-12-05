import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

import type { GetStartedState } from "./steps";

// The Get started guide on All prompts (PRO-56): a checklist of the things a
// new user should try. Each step is done once the user has done it, worked
// out from their data, so nothing is ticked by hand and a step done anywhere
// in the app counts.

/** Whether a findFirst found a row. */
async function exists(find: Promise<object | null>): Promise<boolean> {
  return (await find) !== null;
}

/** What the Get started guide shows for a user. */
export async function getGetStartedState(
  userId: string,
): Promise<GetStartedState> {
  // Prompts in their own library, and ones they made in a workspace.
  const theirs: Prisma.PromptWhereInput = {
    OR: [{ ownerId: userId }, { createdById: userId }],
  };
  const idOnly = { select: { id: true } } as const;
  const newestFirst: Prisma.PromptOrderByWithRelationInput[] = [
    { updatedAt: "desc" },
    { id: "desc" },
  ];
  const ownPrompt = (where: Prisma.PromptWhereInput) =>
    prisma.prompt.findFirst({
      where: { ownerId: userId, deletedAt: null, ...where },
      orderBy: newestFirst,
      select: { id: true, title: true },
    });

  const [user, add, use, optimized, testRun, version, share, withFields, any] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { getStartedHiddenAt: true },
      }),
      exists(prisma.prompt.findFirst({ where: theirs, ...idOnly })),
      // Copying a prompt and test-running it both count as using it.
      exists(
        prisma.prompt.findFirst({
          where: { ...theirs, lastUsedAt: { not: null } },
          ...idOnly,
        }),
      ),
      exists(
        prisma.optimizationRun.findFirst({
          where: { ownerId: userId },
          ...idOnly,
        }),
      ),
      exists(
        prisma.aiCall.findFirst({
          where: { userId, feature: "test-run" },
          ...idOnly,
        }),
      ),
      // A second version: an edit, an accepted optimization or a restore.
      // Versions from before authors were recorded have none, so a version
      // of a prompt in their own library counts too.
      exists(
        prisma.promptVersion.findFirst({
          where: {
            version: { gte: 2 },
            OR: [{ authorId: userId }, { prompt: { ownerId: userId } }],
          },
          ...idOnly,
        }),
      ),
      exists(
        prisma.workspaceMember.findFirst({
          where: { userId },
          select: { workspaceId: true },
        }),
      ),
      ownPrompt({ body: { contains: "{{" } }),
      ownPrompt({}),
    ]);

  return {
    hidden: user?.getStartedHiddenAt != null,
    done: {
      add,
      use,
      improve: optimized || testRun,
      version,
      share,
    },
    tryPrompt: withFields ?? any,
  };
}

/** Hides the guide, or with `hidden` false, shows it again. */
export async function setGetStartedHidden(
  userId: string,
  hidden: boolean,
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { getStartedHiddenAt: hidden ? new Date() : null },
  });
}
