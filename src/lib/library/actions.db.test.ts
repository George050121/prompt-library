import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createCategoryAction,
  deleteCategoryAction,
  updateCategoryAction,
} from "@/lib/categories/actions";
import { listCategories } from "@/lib/categories/service";
import { prisma } from "@/lib/db";
import {
  createFolderAction,
  deleteFolderAction,
  moveFolderAction,
  moveFolderToLibraryAction,
  renameFolderAction,
} from "@/lib/folders/actions";
import { createFolder } from "@/lib/folders/service";
import {
  acceptOptimizationAction,
  discardOptimizationAction,
  optimizePromptAction,
} from "@/lib/optimizations/actions";
import { optimizePromptVersion } from "@/lib/optimizations/service";
import {
  addTagToPromptsAction,
  createPromptAction,
  deletePromptAction,
  deletePromptForeverAction,
  deletePromptsAction,
  duplicatePromptAction,
  movePromptsAction,
  movePromptsToLibraryAction,
  recordPromptCopyAction,
  restorePromptAction,
  restorePromptsAction,
  restoreVersionAction,
  setPromptFavoriteAction,
  setPromptsCategoryAction,
  updatePromptAction,
} from "@/lib/prompts/actions";
import {
  createPrompt,
  deletePrompt,
  updatePrompt,
} from "@/lib/prompts/service";
import { requireUser } from "@/lib/session";
import {
  deleteTagAction,
  mergeTagsAction,
  renameTagAction,
} from "@/lib/tags/actions";
import { listTags } from "@/lib/tags/service";
import {
  acceptInvite,
  createInvite,
  createWorkspace,
} from "@/lib/workspaces/service";

// The server actions for a workspace's library (PRO-50): each one lets a
// member in and keeps everyone else out. Runs against the test database,
// with the session mocked, and Claude too, so nothing is sent to it. Ada
// makes the "Design team" workspace, Grace is a member, and Linus isn't.

vi.mock("@/lib/session", () => ({ requireUser: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`Redirected to ${url}`);
  }),
}));
vi.mock("@/lib/ai/optimizer/optimize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/optimizer/optimize")>()),
  optimizePrompt: vi.fn(async (input: { body: string }) => ({
    ok: true,
    reply: {
      output: {
        optimizedPrompt: `${input.body} Keep it short.`,
        summary: "Shorter.",
        changes: [],
      },
      model: "claude-opus-5-5",
      usage: {
        inputTokens: 1,
        outputTokens: 1,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
      },
    },
  })),
}));

const userIds: string[] = [];
let ada: string;
let grace: string;
let linus: string;
let team: string;
/** In the team's library. */
let promptId: string;
let folderId: string;
let categoryId: string;
let tagId: string;
let otherTagId: string;
let runId: string;

async function newUser(name: string) {
  const user = await prisma.user.create({
    data: { name, email: `library-actions-${randomUUID()}@example.test` },
  });
  userIds.push(user.id);
  return user.id;
}

/** Makes the actions see this user as signed in. */
function signIn(userId: string) {
  vi.mocked(requireUser).mockResolvedValue({ id: userId } as Awaited<
    ReturnType<typeof requireUser>
  >);
}

beforeEach(async () => {
  ada = await newUser("Ada");
  grace = await newUser("Grace");
  linus = await newUser("Linus");
  ({ id: team } = await createWorkspace(ada, { name: "Design team" }));
  const { token } = await createInvite(ada, team);
  await acceptInvite(grace, token);

  promptId = (
    await createPrompt(ada, {
      title: "Team brief",
      body: "Write a brief.",
      workspaceId: team,
    })
  ).id;
  await createPrompt(ada, {
    title: "Tagged",
    body: "x",
    workspaceId: team,
    newTags: ["brief", "draft"],
  });
  const tags = await listTags(ada, team);
  tagId = tags[0]!.id;
  otherTagId = tags[1]!.id;
  folderId = (await createFolder(ada, { name: "Briefs", workspaceId: team }))
    .id;
  categoryId = (await listCategories(ada, team))[0]!.id;
  const run = await optimizePromptVersion(ada, promptId);
  if (!run.ok) throw new Error(run.message);
  runId = run.data.id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.workspace.deleteMany({ where: { members: { none: {} } } });
  await prisma.$disconnect();
});

const notFound = { ok: false, error: "not_found" };
const invalid = (field: string) => ({
  ok: false,
  error: "invalid",
  fieldErrors: { [field]: [expect.any(String)] },
});

type Case = {
  /** What Linus gets back. */
  outsider?: unknown;
  /** Done as Ada first, such as moving the prompt to the trash. */
  setup?: () => Promise<unknown>;
  run: () => Promise<unknown>;
};

const cases: Record<string, Case> = {
  createPromptAction: {
    run: () =>
      createPromptAction({ title: "New", body: "x", workspaceId: team }),
  },
  updatePromptAction: {
    run: () => updatePromptAction(promptId, { body: "Edited." }),
  },
  deletePromptAction: { run: () => deletePromptAction(promptId) },
  restorePromptAction: {
    setup: () => deletePrompt(ada, promptId),
    run: () => restorePromptAction(promptId),
  },
  deletePromptForeverAction: {
    setup: () => deletePrompt(ada, promptId),
    run: () => deletePromptForeverAction(promptId),
  },
  recordPromptCopyAction: { run: () => recordPromptCopyAction(promptId) },
  setPromptFavoriteAction: {
    run: () => setPromptFavoriteAction(promptId, true),
  },
  restoreVersionAction: {
    setup: () => updatePrompt(ada, promptId, { body: "Version 2." }),
    run: () => restoreVersionAction(promptId, 1),
  },
  movePromptsAction: {
    outsider: invalid("folderId"),
    run: () => movePromptsAction({ ids: [promptId], folderId }),
  },
  setPromptsCategoryAction: {
    outsider: invalid("categoryId"),
    run: () => setPromptsCategoryAction({ ids: [promptId], categoryId }),
  },
  addTagToPromptsAction: {
    outsider: invalid("tagIds"),
    run: () => addTagToPromptsAction({ ids: [promptId], tagId }),
  },
  deletePromptsAction: {
    run: () => deletePromptsAction({ ids: [promptId] }),
  },
  restorePromptsAction: {
    setup: () => deletePrompt(ada, promptId),
    run: () => restorePromptsAction({ ids: [promptId] }),
  },
  movePromptsToLibraryAction: {
    run: () =>
      movePromptsToLibraryAction({
        ids: [promptId],
        workspaceId: null,
        folderId: null,
      }),
  },
  createFolderAction: {
    run: () => createFolderAction({ name: "New", workspaceId: team }),
  },
  renameFolderAction: {
    run: () => renameFolderAction(folderId, { name: "Renamed" }),
  },
  moveFolderAction: {
    run: () => moveFolderAction(folderId, { parentId: null, position: 0 }),
  },
  moveFolderToLibraryAction: {
    run: () =>
      moveFolderToLibraryAction(folderId, {
        workspaceId: null,
        parentId: null,
      }),
  },
  deleteFolderAction: {
    run: () => deleteFolderAction(folderId, { contents: "move" }),
  },
  createCategoryAction: {
    run: () => createCategoryAction({ name: "Legal", workspaceId: team }),
  },
  updateCategoryAction: {
    run: () => updateCategoryAction(categoryId, { color: "violet" }),
  },
  deleteCategoryAction: { run: () => deleteCategoryAction(categoryId) },
  renameTagAction: { run: () => renameTagAction(tagId, { name: "renamed" }) },
  mergeTagsAction: {
    run: () => mergeTagsAction(tagId, { targetId: otherTagId }),
  },
  deleteTagAction: { run: () => deleteTagAction(tagId) },
  optimizePromptAction: { run: () => optimizePromptAction(promptId) },
  acceptOptimizationAction: {
    run: () => acceptOptimizationAction(promptId, runId),
  },
  discardOptimizationAction: {
    run: () => discardOptimizationAction(promptId, runId),
  },
};

describe("server actions on a workspace's library", () => {
  it.each(Object.entries(cases))(
    "%s lets members in and keeps others out",
    async (_, { outsider = notFound, setup, run }) => {
      await setup?.();
      signIn(linus);
      expect(await run()).toEqual(outsider);
      signIn(grace);
      expect(await run()).toMatchObject({ ok: true });
    },
  );

  it("duplicatePromptAction lets members in and keeps others out", async () => {
    signIn(linus);
    expect(await duplicatePromptAction(promptId)).toEqual(notFound);
    signIn(grace);
    // On success it opens the copy.
    await expect(duplicatePromptAction(promptId)).rejects.toThrow(
      /^Redirected to \/prompts\//,
    );
    expect(await prisma.prompt.count({ where: { workspaceId: team } })).toBe(3);
  });

  it("nothing Linus tried changed the workspace", async () => {
    const before = await prisma.prompt.findUniqueOrThrow({
      where: { id: promptId },
      include: { tags: true, favorites: true },
    });
    signIn(linus);
    for (const { run } of Object.values(cases)) await run();
    await duplicatePromptAction(promptId);
    expect(
      await prisma.prompt.findUniqueOrThrow({
        where: { id: promptId },
        include: { tags: true, favorites: true },
      }),
    ).toEqual(before);
    expect(await prisma.prompt.count({ where: { workspaceId: team } })).toBe(2);
    expect(await prisma.folder.count({ where: { workspaceId: team } })).toBe(1);
    expect(await prisma.tag.count({ where: { workspaceId: team } })).toBe(2);
    expect(
      await prisma.optimizationRun.findUniqueOrThrow({
        where: { id: runId },
        select: { status: true },
      }),
    ).toEqual({ status: "PENDING" });
  });
});
