import { randomUUID } from "node:crypto";

import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ClaudeClient } from "@/lib/ai/claude";
import { DEFAULT_CATEGORIES } from "@/lib/categories/defaults";
import {
  CategoryNameTakenError,
  CategoryNotFoundError,
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  updateCategory,
} from "@/lib/categories/service";
import { prisma } from "@/lib/db";
import {
  countUnfiledPrompts,
  createFolder,
  deleteFolder,
  FolderNotFoundError,
  FolderRuleError,
  getFolder,
  getFolderDetails,
  getFolderTree,
  moveFolder,
  moveFolderToLibrary,
  renameFolder,
} from "@/lib/folders/service";
import { importBundleSchema } from "@/lib/import-export/format";
import { listLibraries } from "@/lib/library/service";
import {
  exportLibrary,
  importLibrary,
  previewImport,
} from "@/lib/import-export/service";
import {
  acceptOptimization,
  discardOptimization,
  getOptimization,
  listOptimizations,
  optimizePromptVersion,
} from "@/lib/optimizations/service";
import { paletteResults } from "@/lib/palette/service";
import {
  type CreatePromptInput,
  listPromptsSchema,
} from "@/lib/prompts/schemas";
import {
  addTagToPrompts,
  createPrompt,
  deletePrompt,
  deletePromptForever,
  deletePrompts,
  duplicatePrompt,
  getPrompt,
  getPromptDetails,
  getPromptFormOptions,
  getPromptHistory,
  listPrompts,
  listTrash,
  movePrompts,
  movePromptsToLibrary,
  PromptNotFoundError,
  recordPromptUse,
  restorePrompt,
  restorePrompts,
  restoreVersion,
  setPromptFavorite,
  setPromptsCategory,
  updatePrompt,
} from "@/lib/prompts/service";
import {
  deleteTag,
  getTag,
  listTags,
  mergeTags,
  renameTag,
  TagNotFoundError,
} from "@/lib/tags/service";
import type { TestRunEvent } from "@/lib/test-runs/schemas";
import { runTest, testRunText } from "@/lib/test-runs/service";
import {
  acceptInvite,
  createInvite,
  createWorkspace,
  deleteWorkspace,
  leaveWorkspace,
  removeMember,
  WorkspaceNotFoundError,
} from "@/lib/workspaces/service";

// Who can see and change what's in a workspace's library (PRO-50). Runs
// against the test database. Every test gets new users: Ada makes the "Design
// team" workspace and Grace joins it as a member. Linus is never in it: to
// him, everything in it is "not found", and nothing he tries changes it.

const userIds: string[] = [];
let ada: string;
let grace: string;
let linus: string;
let team: string;

async function newUser(name: string) {
  const user = await prisma.user.create({
    data: { name, email: `library-${randomUUID()}@example.test` },
  });
  userIds.push(user.id);
  return user.id;
}

beforeEach(async () => {
  ada = await newUser("Ada");
  grace = await newUser("Grace");
  linus = await newUser("Linus");
  ({ id: team } = await createWorkspace(ada, { name: "Design team" }));
  const { token } = await createInvite(ada, team);
  await acceptInvite(grace, token);
});

afterAll(async () => {
  // Workspaces whose members are all gone go too, with their libraries.
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.workspace.deleteMany({ where: { members: { none: {} } } });
  await prisma.$disconnect();
});

/** A prompt in the team's library, made by Ada. */
const teamPrompt = (fields: Partial<CreatePromptInput> = {}) =>
  createPrompt(ada, {
    title: "Team brief",
    body: "Write a brief about {{topic}}.",
    workspaceId: team,
    ...fields,
  });

const params = (input: object = {}) => listPromptsSchema.parse(input);
const ids = (items: { id: string }[]) => items.map((item) => item.id);
const field = (name: string) => expect.objectContaining({ field: name });

describe("prompts", () => {
  it("are created in a workspace by its members only", async () => {
    const prompt = await createPrompt(grace, {
      title: "Kickoff",
      body: "Plan the kickoff.",
      workspaceId: team,
    });
    expect(prompt.workspaceId).toBe(team);
    expect(await getPrompt(ada, prompt.id)).toMatchObject({ title: "Kickoff" });

    await expect(
      createPrompt(linus, { title: "Mine", body: "x", workspaceId: team }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);
    expect(await prisma.prompt.count({ where: { workspaceId: team } })).toBe(1);
  });

  it("go in their folder's library", async () => {
    const folder = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const prompt = await createPrompt(grace, {
      title: "Brief",
      body: "x",
      folderId: folder.id,
    });
    expect(prompt).toMatchObject({
      workspaceId: team,
      folder: { id: folder.id },
    });

    await expect(
      createPrompt(linus, { title: "Brief", body: "x", folderId: folder.id }),
    ).rejects.toEqual(field("folderId"));
  });

  it("keep their folder, category and tags in their own library", async () => {
    const ownFolder = await createFolder(grace, { name: "Mine" });
    const ownCategory = await createCategory(grace, { name: "Personal" });
    const own = await createPrompt(grace, {
      title: "Mine",
      body: "x",
      newTags: ["mine"],
    });
    const base = { title: "Shared", body: "x", workspaceId: team };

    await expect(
      createPrompt(grace, { ...base, folderId: ownFolder.id }),
    ).rejects.toEqual(field("folderId"));
    await expect(
      createPrompt(grace, { ...base, categoryId: ownCategory.id }),
    ).rejects.toEqual(field("categoryId"));
    await expect(
      createPrompt(grace, { ...base, tagIds: ids(own.tags) }),
    ).rejects.toEqual(field("tagIds"));

    const prompt = await teamPrompt();
    await expect(
      updatePrompt(grace, prompt.id, { folderId: ownFolder.id }),
    ).rejects.toEqual(field("folderId"));
    await expect(
      updatePrompt(grace, prompt.id, { categoryId: ownCategory.id }),
    ).rejects.toEqual(field("categoryId"));
    await expect(
      updatePrompt(grace, prompt.id, { tagIds: ids(own.tags) }),
    ).rejects.toEqual(field("tagIds"));
  });

  it("are read by members only", async () => {
    const folder = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const prompt = await teamPrompt({ folderId: folder.id });

    expect(await getPrompt(grace, prompt.id)).toMatchObject({
      id: prompt.id,
      workspaceId: team,
    });
    expect(await getPrompt(linus, prompt.id)).toBeNull();

    expect((await getPromptDetails(grace, prompt.id))?.folderTrail).toEqual([
      { id: folder.id, name: "Briefs" },
    ]);
    expect(await getPromptDetails(linus, prompt.id)).toBeNull();

    expect(await getPromptHistory(grace, prompt.id)).toMatchObject({
      versions: [expect.objectContaining({ version: 1 })],
    });
    expect(await getPromptHistory(linus, prompt.id)).toBeNull();
  });

  it("are edited by members only, with their history", async () => {
    const prompt = await teamPrompt();

    const edited = await updatePrompt(grace, prompt.id, {
      body: "Write a short brief about {{topic}}.",
      newTags: ["brief"],
    });
    expect(edited).toMatchObject({
      versionCount: 2,
      tags: [expect.objectContaining({ name: "brief" })],
    });
    // The new tag is the workspace's, not Grace's own.
    expect((await listTags(ada, team)).map((tag) => tag.name)).toEqual([
      "brief",
    ]);
    expect(await listTags(grace)).toEqual([]);

    await expect(
      updatePrompt(linus, prompt.id, { body: "Mine now." }),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
    await expect(restoreVersion(linus, prompt.id, 1)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    expect(await restoreVersion(ada, prompt.id, 1)).toEqual({
      version: 3,
      restored: true,
    });
    expect((await getPrompt(grace, prompt.id))?.body).toBe(prompt.body);
  });

  it("are copied by members only, and the copy stays in the workspace", async () => {
    const prompt = await teamPrompt();
    expect(await duplicatePrompt(grace, prompt.id)).toMatchObject({
      workspaceId: team,
      title: "Team brief (copy)",
    });
    await expect(duplicatePrompt(linus, prompt.id)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
  });

  it("go to a trash every member sees, and nobody else", async () => {
    const prompt = await teamPrompt();
    await expect(deletePrompt(linus, prompt.id)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    await deletePrompt(grace, prompt.id);

    expect(ids(await listTrash(ada, team))).toEqual([prompt.id]);
    expect(await listTrash(ada)).toEqual([]);
    await expect(listTrash(linus, team)).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
    await expect(restorePrompt(linus, prompt.id)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    await expect(deletePromptForever(linus, prompt.id)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );

    await restorePrompt(ada, prompt.id);
    expect(await getPrompt(grace, prompt.id)).not.toBeNull();
    await deletePrompt(ada, prompt.id);
    await deletePromptForever(grace, prompt.id);
    expect(await prisma.prompt.count({ where: { id: prompt.id } })).toBe(0);
  });

  it("count every member's uses", async () => {
    const prompt = await teamPrompt();
    await recordPromptUse(ada, prompt.id);
    await recordPromptUse(grace, prompt.id);
    await expect(recordPromptUse(linus, prompt.id)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    expect((await getPrompt(ada, prompt.id))?.usageCount).toBe(2);
  });

  it("have personal favorites", async () => {
    const prompt = await teamPrompt();
    const favorites = async (user: string) =>
      ids(
        (await listPrompts(user, params({ favoritesOnly: true }), team)).items,
      );

    await setPromptFavorite(grace, prompt.id, true);
    expect((await getPrompt(grace, prompt.id))?.isFavorite).toBe(true);
    expect((await getPrompt(ada, prompt.id))?.isFavorite).toBe(false);
    expect(await favorites(grace)).toEqual([prompt.id]);
    expect(await favorites(ada)).toEqual([]);
    await expect(
      setPromptFavorite(linus, prompt.id, true),
    ).rejects.toBeInstanceOf(PromptNotFoundError);

    // Starring in an edit is personal too.
    await updatePrompt(ada, prompt.id, { isFavorite: true });
    await setPromptFavorite(grace, prompt.id, false);
    expect((await getPrompt(ada, prompt.id))?.isFavorite).toBe(true);
    expect((await getPrompt(grace, prompt.id))?.isFavorite).toBe(false);
  });

  it("are listed and searched in their workspace, by members only", async () => {
    const shared = await teamPrompt({ title: "Quarterly roadmap" });
    const own = await createPrompt(ada, { title: "Roadmap notes", body: "x" });
    const list = async (
      user: string,
      input = {},
      workspaceId: string | null = team,
    ) => ids((await listPrompts(user, params(input), workspaceId)).items);

    expect(await list(grace)).toEqual([shared.id]);
    expect(await list(grace, { search: "roadmap" })).toEqual([shared.id]);
    // Each library lists only its own prompts.
    expect(await list(ada, {}, null)).toEqual([own.id]);
    expect(await list(ada, { search: "roadmap" }, null)).toEqual([own.id]);

    await expect(list(linus)).rejects.toBeInstanceOf(WorkspaceNotFoundError);
    await expect(list(linus, { search: "roadmap" })).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
    expect(await list(linus, { search: "roadmap" }, null)).toEqual([]);
    expect((await paletteResults(linus, "roadmap")).prompts).toEqual([]);
  });

  it("have the workspace's folders, categories and tags in the form", async () => {
    await createFolder(ada, { name: "Briefs", workspaceId: team });
    await createFolder(grace, { name: "Mine" });
    const options = await getPromptFormOptions(grace, team);
    expect(options.folders.map((folder) => folder.path)).toEqual(["Briefs"]);
    expect(options.categories.map((category) => category.name)).toEqual(
      DEFAULT_CATEGORIES.map((category) => category.name),
    );
    await expect(getPromptFormOptions(linus, team)).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
  });

  it("are changed in bulk by members only, within their library", async () => {
    const prompt = await teamPrompt();
    const tagged = await teamPrompt({ title: "Tagged", newTags: ["brief"] });
    const folder = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const [category] = await listCategories(ada, team);
    const [tag] = await listTags(ada, team);
    const own = await createPrompt(grace, { title: "Mine", body: "x" });
    const both = [prompt.id, own.id];

    // Linus can't use the workspace's folder, category or tag, or touch its
    // prompts.
    await expect(movePrompts(linus, [prompt.id], folder.id)).rejects.toEqual(
      field("folderId"),
    );
    await expect(
      setPromptsCategory(linus, [prompt.id], category!.id),
    ).rejects.toEqual(field("categoryId"));
    await expect(addTagToPrompts(linus, [prompt.id], tag!.id)).rejects.toEqual(
      field("tagIds"),
    );
    expect(await movePrompts(linus, [prompt.id], null)).toBe(0);
    expect(await setPromptsCategory(linus, [prompt.id], null)).toBe(0);
    expect(await deletePrompts(linus, [prompt.id])).toBe(0);

    // Grace can, on the workspace's prompts: her own stays as it is.
    expect(await movePrompts(grace, both, folder.id)).toBe(1);
    expect(await setPromptsCategory(grace, both, category!.id)).toBe(1);
    expect(await addTagToPrompts(grace, both, tag!.id)).toEqual({
      added: 1,
      alreadyTagged: 0,
      full: 0,
    });
    expect(await getPrompt(ada, prompt.id)).toMatchObject({
      folder: { id: folder.id },
      category: { id: category!.id },
      tags: [{ id: tag!.id, name: "brief" }],
    });
    expect(await getPrompt(grace, own.id)).toMatchObject({
      folder: null,
      category: null,
      tags: [],
    });

    expect(await deletePrompts(grace, [prompt.id, tagged.id])).toBe(2);
    expect(await restorePrompts(linus, [prompt.id, tagged.id])).toBe(0);
    expect(await restorePrompts(ada, [prompt.id, tagged.id])).toBe(2);
  });
});

describe("folders", () => {
  it("are created in a workspace by its members only", async () => {
    const top = await createFolder(grace, {
      name: "Briefs",
      workspaceId: team,
    });
    await createFolder(grace, { name: "2027", parentId: top.id });
    expect(await getFolderTree(ada, team)).toEqual([
      expect.objectContaining({
        name: "Briefs",
        children: [expect.objectContaining({ name: "2027" })],
      }),
    ]);

    await expect(
      createFolder(linus, { name: "Mine", workspaceId: team }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);
    await expect(
      createFolder(linus, { name: "Mine", parentId: top.id }),
    ).rejects.toEqual(field("parentId"));
    // A parent in another library than the workspace named doesn't do.
    const own = await createFolder(grace, { name: "Mine" });
    await expect(
      createFolder(grace, { name: "Sub", parentId: own.id, workspaceId: team }),
    ).rejects.toEqual(field("parentId"));
  });

  it("have names that are unique per library", async () => {
    await createFolder(ada, { name: "Briefs" });
    await createFolder(ada, { name: "Briefs", workspaceId: team });
    await expect(
      createFolder(grace, { name: "briefs", workspaceId: team }),
    ).rejects.toBeInstanceOf(FolderRuleError);
  });

  it("are read by members only", async () => {
    const folder = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    await teamPrompt({ folderId: folder.id });
    await teamPrompt();

    expect(await getFolder(grace, folder.id)).toMatchObject({ name: "Briefs" });
    expect(await getFolder(linus, folder.id)).toBeNull();
    expect(await getFolderDetails(grace, folder.id)).toMatchObject({
      workspaceId: team,
      folder: { promptCount: 1 },
    });
    expect(await getFolderDetails(linus, folder.id)).toBeNull();
    expect(ids(await getFolderTree(grace, team))).toEqual([folder.id]);
    expect(await getFolderTree(ada)).toEqual([]);
    await expect(getFolderTree(linus, team)).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
    expect(await countUnfiledPrompts(grace, team)).toBe(1);
    expect(await countUnfiledPrompts(ada)).toBe(0);
    await expect(countUnfiledPrompts(linus, team)).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
  });

  it("are renamed, moved and deleted by members only", async () => {
    const briefs = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const drafts = await createFolder(ada, {
      name: "Drafts",
      workspaceId: team,
    });
    const prompt = await teamPrompt({ folderId: briefs.id });

    await expect(renameFolder(linus, briefs.id, "Mine")).rejects.toBeInstanceOf(
      FolderNotFoundError,
    );
    await expect(
      moveFolder(linus, briefs.id, { parentId: drafts.id }),
    ).rejects.toBeInstanceOf(FolderNotFoundError);
    await expect(
      deleteFolder(linus, briefs.id, "trash"),
    ).rejects.toBeInstanceOf(FolderNotFoundError);

    await renameFolder(grace, briefs.id, "Team briefs");
    await moveFolder(grace, briefs.id, { parentId: drafts.id });
    // A parent in another library doesn't do: that's moveFolderToLibrary.
    const own = await createFolder(grace, { name: "Mine" });
    await expect(
      moveFolder(grace, briefs.id, { parentId: own.id }),
    ).rejects.toEqual(field("parentId"));

    expect(await deleteFolder(grace, drafts.id, "trash")).toEqual({
      contents: "trash",
      subfolders: 1,
      prompts: 1,
    });
    expect(ids(await listTrash(ada, team))).toEqual([prompt.id]);
  });
});

describe("categories", () => {
  it("start as the default set in a new workspace", async () => {
    expect(
      (await listCategories(grace, team)).map((category) => category.name),
    ).toEqual(DEFAULT_CATEGORIES.map((category) => category.name));
    await expect(listCategories(linus, team)).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
  });

  it("are created, read, changed and deleted by members only", async () => {
    const legal = await createCategory(grace, {
      name: "Legal",
      workspaceId: team,
    });
    await expect(
      createCategory(linus, { name: "Legal 2", workspaceId: team }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);
    // Names are unique per library.
    await expect(
      createCategory(ada, { name: "legal", workspaceId: team }),
    ).rejects.toBeInstanceOf(CategoryNameTakenError);
    await createCategory(ada, { name: "Legal" });

    expect(await getCategory(ada, legal.id)).toMatchObject({ name: "Legal" });
    expect(await getCategory(linus, legal.id)).toBeNull();
    await expect(
      updateCategory(linus, legal.id, { name: "Mine" }),
    ).rejects.toBeInstanceOf(CategoryNotFoundError);
    expect(
      await updateCategory(ada, legal.id, { color: "violet" }),
    ).toMatchObject({ color: "violet" });
    await expect(deleteCategory(linus, legal.id)).rejects.toBeInstanceOf(
      CategoryNotFoundError,
    );
    await teamPrompt({ categoryId: legal.id });
    expect(await deleteCategory(grace, legal.id)).toEqual({ prompts: 1 });
  });
});

describe("tags", () => {
  it("are read, renamed, merged and deleted by members only", async () => {
    await teamPrompt({ newTags: ["brief", "draft"] });
    const [brief, draft] = await listTags(grace, team);
    await expect(listTags(linus, team)).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
    expect(await getTag(grace, brief!.id)).toEqual({
      id: brief!.id,
      name: "brief",
      workspace: { id: team, name: "Design team" },
    });
    expect(await getTag(linus, brief!.id)).toBeNull();
    await expect(renameTag(linus, brief!.id, "mine")).rejects.toBeInstanceOf(
      TagNotFoundError,
    );
    await expect(mergeTags(linus, draft!.id, brief!.id)).rejects.toBeInstanceOf(
      TagNotFoundError,
    );
    await expect(deleteTag(linus, brief!.id)).rejects.toBeInstanceOf(
      TagNotFoundError,
    );

    // Names are per library: Ada's own #summary doesn't stop the rename.
    await createPrompt(ada, { title: "Mine", body: "x", newTags: ["summary"] });
    await renameTag(grace, brief!.id, "summary");
    // Another library's tag can't be merged into.
    const [own] = await listTags(ada);
    await expect(mergeTags(grace, draft!.id, own!.id)).rejects.toEqual(
      field("targetId"),
    );
    expect(await mergeTags(grace, draft!.id, brief!.id)).toEqual({
      prompts: 1,
    });
    expect(await deleteTag(ada, brief!.id)).toEqual({ prompts: 1 });
  });
});

describe("Optimize and Test run", () => {
  /** A stand-in for Claude that answers with this optimized prompt. */
  function optimizer(optimizedPrompt: string) {
    const answer = {
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content: [
        {
          type: "text",
          text: JSON.stringify({
            optimizedPrompt,
            summary: "Shorter.",
            changes: [{ description: "Cut words", reason: "Clearer." }],
          }),
          citations: null,
        },
      ],
      stop_reason: "end_turn",
      stop_sequence: null,
      stop_details: null,
      usage: {
        input_tokens: 10,
        output_tokens: 20,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
      },
    };
    const stream = vi.fn(() => ({ finalMessage: async () => answer }));
    return {
      client: { beta: { messages: { stream } } } as unknown as Anthropic,
      model: "claude-opus-5-5",
    } satisfies ClaudeClient;
  }

  /** A stand-in for Claude that streams this answer. */
  function streamer(text: string) {
    const stream = vi.fn(() => ({
      async *[Symbol.asyncIterator]() {
        yield {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text },
        };
      },
      finalMessage: async () => ({
        id: "msg_2",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        stop_reason: "end_turn",
        stop_sequence: null,
        content: [],
        usage: {
          input_tokens: 5,
          output_tokens: 5,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
        },
      }),
    }));
    return {
      client: { messages: { stream } } as unknown as Anthropic,
      model: "claude-opus-5-5",
    } satisfies ClaudeClient;
  }

  const calls = (userId: string) => prisma.aiCall.count({ where: { userId } });

  it("optimize a workspace's prompt for members only, on their own limit", async () => {
    const prompt = await teamPrompt();
    const better = "Write a short brief about {{topic}}.";
    await expect(
      optimizePromptVersion(linus, prompt.id, {}, optimizer(better)),
    ).rejects.toBeInstanceOf(PromptNotFoundError);

    const outcome = await optimizePromptVersion(
      grace,
      prompt.id,
      {},
      optimizer(better),
    );
    if (!outcome.ok) throw new Error(outcome.message);
    const runId = outcome.data.id;
    expect(await calls(grace)).toBe(1);
    expect(await calls(ada)).toBe(0);
    expect(await calls(linus)).toBe(0);

    // Every member sees the run and can decide it; nobody else can.
    expect(await getOptimization(ada, prompt.id, runId)).toMatchObject({
      id: runId,
      optimizedPrompt: better,
    });
    expect(await getOptimization(linus, prompt.id, runId)).toBeNull();
    expect((await listOptimizations(ada, prompt.id))?.total).toBe(1);
    expect(await listOptimizations(linus, prompt.id)).toBeNull();
    expect(await acceptOptimization(linus, prompt.id, runId)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await discardOptimization(linus, prompt.id, runId)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await acceptOptimization(ada, prompt.id, runId)).toEqual({
      ok: true,
      data: { version: 2, changed: true },
    });

    const again = await optimizePromptVersion(
      ada,
      prompt.id,
      {},
      optimizer("Write a brief on {{topic}}."),
    );
    if (!again.ok) throw new Error(again.message);
    expect(await discardOptimization(grace, prompt.id, again.data.id)).toEqual({
      ok: true,
    });
  });

  it("test run a workspace's prompt for members only, on their own limit", async () => {
    const prompt = await teamPrompt();
    const values = { topic: "pricing" };
    expect(
      await testRunText(linus, prompt.id, { source: "current", values }),
    ).toBeNull();
    const text = await testRunText(grace, prompt.id, {
      source: "current",
      values,
    });
    expect(text).toBe("Write a brief about pricing.");

    const events: TestRunEvent[] = [];
    for await (const event of runTest(
      grace,
      prompt.id,
      text!,
      undefined,
      streamer("Pricing brief"),
    )) {
      events.push(event);
    }
    expect(events[0]).toEqual({ type: "text", text: "Pricing brief" });
    expect(await calls(grace)).toBe(1);
    expect((await getPrompt(ada, prompt.id))?.usageCount).toBe(1);

    // A run of an optimization, too.
    const outcome = await optimizePromptVersion(
      ada,
      prompt.id,
      {},
      optimizer("Write a short brief about {{topic}}."),
    );
    if (!outcome.ok) throw new Error(outcome.message);
    const run = {
      source: "optimized" as const,
      runId: outcome.data.id,
      values,
    };
    expect(await testRunText(grace, prompt.id, run)).toBe(
      "Write a short brief about pricing.",
    );
    expect(await testRunText(linus, prompt.id, run)).toBeNull();
  });
});

describe("export and import", () => {
  it("export a workspace's library for members only", async () => {
    const folder = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const prompt = await teamPrompt({ folderId: folder.id });
    await setPromptFavorite(grace, prompt.id, true);

    expect(
      (await exportLibrary(grace, { workspaceId: team }))?.prompts,
    ).toEqual([
      expect.objectContaining({
        title: "Team brief",
        folder: ["Briefs"],
        isFavorite: true,
      }),
    ]);
    // Favorites in the file are the person's own.
    expect(
      (await exportLibrary(ada, { workspaceId: team }))?.prompts[0]?.isFavorite,
    ).toBe(false);
    expect((await exportLibrary(ada))?.prompts).toEqual([]);
    expect(
      (await exportLibrary(grace, { folderId: folder.id }))?.prompts,
    ).toHaveLength(1);

    await expect(
      exportLibrary(linus, { workspaceId: team }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);
    expect(await exportLibrary(linus, { folderId: folder.id })).toBeNull();
  });

  it("import into a workspace's library for members only", async () => {
    const bundle = importBundleSchema.parse({
      prompts: [
        {
          title: "From a file",
          body: "Hello.",
          folder: ["Imported"],
          category: "Legal",
          tags: ["filed"],
          isFavorite: true,
        },
      ],
    });

    expect(await previewImport(grace, bundle, team)).toMatchObject({
      newFolders: [["Imported"]],
      newCategories: ["Legal"],
      newTags: ["filed"],
    });
    await expect(previewImport(linus, bundle, team)).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
    await expect(
      importLibrary(linus, bundle, "skip", new Date(), team),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);

    expect(
      await importLibrary(grace, bundle, "skip", new Date(), team),
    ).toMatchObject({ created: 1, folders: 1, categories: 1, tags: 1 });
    const [imported] = (await listPrompts(ada, params(), team)).items;
    expect(imported).toMatchObject({
      title: "From a file",
      folder: { name: "Imported" },
      category: { name: "Legal" },
      tags: [expect.objectContaining({ name: "filed" })],
      isFavorite: false,
    });
    expect((await getPrompt(grace, imported!.id))?.isFavorite).toBe(true);
    expect((await listPrompts(grace, params())).items).toEqual([]);
  });
});

describe("leaving a workspace", () => {
  it("takes access away at once", async () => {
    const folder = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const prompt = await teamPrompt({ folderId: folder.id });
    expect(await getPrompt(grace, prompt.id)).not.toBeNull();

    await removeMember(ada, team, grace);

    expect(await getPrompt(grace, prompt.id)).toBeNull();
    expect(await getFolder(grace, folder.id)).toBeNull();
    await expect(
      updatePrompt(grace, prompt.id, { body: "Still here?" }),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
    await expect(deletePrompt(grace, prompt.id)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    await expect(renameFolder(grace, folder.id, "Mine")).rejects.toBeInstanceOf(
      FolderNotFoundError,
    );
    await expect(listPrompts(grace, params(), team)).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );
    await expect(
      createPrompt(grace, { title: "x", body: "x", workspaceId: team }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);
  });

  it("leaves what someone made, even when they delete their account", async () => {
    const prompt = await createPrompt(grace, {
      title: "Grace's brief",
      body: "x",
      workspaceId: team,
    });
    const folder = await createFolder(grace, {
      name: "Grace's folder",
      workspaceId: team,
    });
    const createdBy = async () =>
      (
        await prisma.prompt.findUniqueOrThrow({
          where: { id: prompt.id },
          select: { createdById: true },
        })
      ).createdById;

    await leaveWorkspace(grace, team);
    expect(await getPrompt(ada, prompt.id)).not.toBeNull();
    expect(await createdBy()).toBe(grace);

    await prisma.user.delete({ where: { id: grace } });
    expect(await getPrompt(ada, prompt.id)).toMatchObject({
      title: "Grace's brief",
    });
    expect(await getFolder(ada, folder.id)).not.toBeNull();
    expect(await createdBy()).toBeNull();
  });

  it("deleting the workspace deletes its library", async () => {
    const folder = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    await createFolder(ada, { name: "2027", parentId: folder.id });
    const prompt = await teamPrompt({
      folderId: folder.id,
      newTags: ["brief"],
    });
    await deleteWorkspace(ada, team);
    expect(await prisma.prompt.count({ where: { id: prompt.id } })).toBe(0);
    expect(await prisma.folder.count({ where: { workspaceId: team } })).toBe(0);
    expect(await prisma.category.count({ where: { workspaceId: team } })).toBe(
      0,
    );
    expect(await prisma.tag.count({ where: { workspaceId: team } })).toBe(0);
  });
});

describe("moving prompts to another library", () => {
  it("shares them with their history, matching categories and tags by name", async () => {
    const legal = await createCategory(ada, { name: "Legal", color: "violet" });
    const prompt = await createPrompt(ada, {
      title: "NDA",
      body: "Draft an NDA.",
      categoryId: legal.id,
      newTags: ["contract"],
    });
    await updatePrompt(ada, prompt.id, { body: "Draft a mutual NDA." });
    await setPromptFavorite(ada, prompt.id, true);
    const updatedAt = async () =>
      (
        await prisma.prompt.findUniqueOrThrow({
          where: { id: prompt.id },
          select: { updatedAt: true },
        })
      ).updatedAt;
    const before = await updatedAt();
    const folder = await createFolder(ada, {
      name: "Contracts",
      workspaceId: team,
    });

    expect(
      await movePromptsToLibrary(ada, [prompt.id], {
        workspaceId: team,
        folderId: folder.id,
      }),
    ).toBe(1);

    const shared = await getPrompt(grace, prompt.id);
    expect(shared).toMatchObject({
      workspaceId: team,
      folder: { id: folder.id },
      category: { name: "Legal", color: "violet" },
      tags: [expect.objectContaining({ name: "contract" })],
      versionCount: 2,
      isFavorite: false,
    });
    expect(shared?.category?.id).not.toBe(legal.id);
    expect((await getPrompt(ada, prompt.id))?.isFavorite).toBe(true);
    expect((await listTags(grace, team)).map((tag) => tag.name)).toEqual([
      "contract",
    ]);
    // Moving isn't editing.
    expect(await updatedAt()).toEqual(before);
    expect((await listPrompts(ada, params())).items).toEqual([]);
  });

  it("use the workspace's category with the same name", async () => {
    const writing = await createCategory(ada, { name: "writing" });
    const prompt = await createPrompt(ada, {
      title: "Post",
      body: "x",
      categoryId: writing.id,
    });
    await movePromptsToLibrary(ada, [prompt.id], {
      workspaceId: team,
      folderId: null,
    });
    const categories = await listCategories(ada, team);
    expect(categories).toHaveLength(DEFAULT_CATEGORIES.length);
    expect((await getPrompt(ada, prompt.id))?.category?.id).toBe(
      categories.find((category) => category.name === "Writing")?.id,
    );
  });

  it("only go to a workspace the user is in, with prompts they can see", async () => {
    const prompt = await createPrompt(ada, { title: "Mine", body: "x" });
    const own = await createFolder(ada, { name: "Mine" });
    const { id: elsewhere } = await createWorkspace(linus, { name: "Other" });

    await expect(
      movePromptsToLibrary(ada, [prompt.id], {
        workspaceId: elsewhere,
        folderId: null,
      }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);
    await expect(
      movePromptsToLibrary(ada, [prompt.id], {
        workspaceId: team,
        folderId: own.id,
      }),
    ).rejects.toEqual(field("folderId"));
    expect(
      await movePromptsToLibrary(grace, [prompt.id], {
        workspaceId: team,
        folderId: null,
      }),
    ).toBe(0);
    expect((await getPrompt(ada, prompt.id))?.workspaceId).toBeNull();
  });

  it("bring them back to someone's own library, out of teammates' sight", async () => {
    const prompt = await teamPrompt();
    await setPromptFavorite(ada, prompt.id, true);
    expect(
      await movePromptsToLibrary(grace, [prompt.id], {
        workspaceId: null,
        folderId: null,
      }),
    ).toBe(1);
    expect(await getPrompt(ada, prompt.id)).toBeNull();
    expect(await getPrompt(grace, prompt.id)).toMatchObject({
      workspaceId: null,
    });
    expect(
      await prisma.promptFavorite.count({ where: { promptId: prompt.id } }),
    ).toBe(0);
  });
});

describe("moving a folder to another library", () => {
  it("shares it with its subfolders, prompts and their history", async () => {
    const top = await createFolder(ada, { name: "Marketing" });
    const sub = await createFolder(ada, { name: "Emails", parentId: top.id });
    const launch = await createPrompt(ada, {
      title: "Launch",
      body: "x",
      folderId: top.id,
    });
    const welcome = await createPrompt(ada, {
      title: "Welcome",
      body: "x",
      folderId: sub.id,
      newTags: ["email"],
    });
    await updatePrompt(ada, welcome.id, { body: "Welcome aboard." });
    const old = await createPrompt(ada, {
      title: "Old",
      body: "x",
      folderId: sub.id,
    });
    await deletePrompt(ada, old.id);

    await expect(
      moveFolderToLibrary(linus, top.id, { workspaceId: team, parentId: null }),
    ).rejects.toBeInstanceOf(FolderNotFoundError);
    await expect(
      moveFolderToLibrary(grace, top.id, { workspaceId: team, parentId: null }),
    ).rejects.toBeInstanceOf(FolderNotFoundError);
    await moveFolderToLibrary(ada, top.id, {
      workspaceId: team,
      parentId: null,
    });

    expect(await getFolderTree(grace, team)).toEqual([
      expect.objectContaining({
        id: top.id,
        promptCount: 1,
        children: [expect.objectContaining({ id: sub.id, promptCount: 1 })],
      }),
    ]);
    expect(await getFolderTree(ada)).toEqual([]);
    expect(await getPrompt(grace, launch.id)).toMatchObject({
      workspaceId: team,
      folder: { id: top.id },
    });
    expect(await getPrompt(grace, welcome.id)).toMatchObject({
      folder: { id: sub.id },
      versionCount: 2,
      tags: [expect.objectContaining({ name: "email" })],
    });
    // The trash goes too, so a restored prompt comes back to its folder.
    expect(ids(await listTrash(grace, team))).toEqual([old.id]);
    await restorePrompt(grace, old.id);
    expect(await getPrompt(grace, old.id)).toMatchObject({
      folder: { id: sub.id },
    });
  });

  it("needs a free name, a folder there and a workspace the user is in", async () => {
    await createFolder(ada, { name: "Marketing", workspaceId: team });
    const own = await createFolder(ada, { name: "Marketing" });
    const other = await createFolder(ada, { name: "Other" });
    const { id: elsewhere } = await createWorkspace(linus, { name: "Other" });

    await expect(
      moveFolderToLibrary(ada, own.id, { workspaceId: team, parentId: null }),
    ).rejects.toEqual(
      expect.objectContaining({
        field: "parentId",
        message:
          "There’s already a folder called “Marketing” at the top level.",
      }),
    );
    await expect(
      moveFolderToLibrary(ada, own.id, {
        workspaceId: team,
        parentId: other.id,
      }),
    ).rejects.toEqual(field("parentId"));
    await expect(
      moveFolderToLibrary(ada, own.id, {
        workspaceId: elsewhere,
        parentId: null,
      }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);
    expect(await getFolder(ada, own.id)).not.toBeNull();
  });

  it("brings it back to someone's own library, or moves it within one", async () => {
    const shared = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const drafts = await createFolder(grace, { name: "Drafts" });
    await moveFolderToLibrary(grace, shared.id, {
      workspaceId: null,
      parentId: drafts.id,
    });
    expect(await getFolder(ada, shared.id)).toBeNull();
    expect(await getFolderTree(grace)).toEqual([
      expect.objectContaining({
        id: drafts.id,
        children: [expect.objectContaining({ id: shared.id })],
      }),
    ]);

    // Within one library, it's an ordinary move.
    await moveFolderToLibrary(grace, shared.id, {
      workspaceId: null,
      parentId: null,
    });
    expect((await getFolder(grace, shared.id))?.parentId).toBeNull();
  });
});

// Sharing in the app (PRO-51): what's shared shows up wherever the user
// looks, labelled with its workspace, and nowhere for anyone outside it.
describe("shared prompts in the app", () => {
  it("are listed with the user's own when searching everywhere", async () => {
    const shared = await teamPrompt({ title: "Quarterly roadmap" });
    const own = await createPrompt(ada, { title: "Roadmap notes", body: "x" });
    const outside = await createPrompt(linus, { title: "Roadmap", body: "x" });
    const everywhere = async (user: string, input = {}) =>
      (await listPrompts(user, params(input), null, { everywhere: true }))
        .items;

    const found = await everywhere(ada, { search: "roadmap" });
    expect(ids(found).sort()).toEqual([shared.id, own.id].sort());
    expect(found.find((item) => item.id === shared.id)?.workspace).toEqual({
      id: team,
      name: "Design team",
    });
    expect(found.find((item) => item.id === own.id)?.workspace).toBeNull();
    // Without a search too, and for a member with nothing of their own.
    expect(ids(await everywhere(grace))).toEqual([shared.id]);
    expect(ids(await everywhere(linus, { search: "roadmap" }))).toEqual([
      outside.id,
    ]);
  });

  it("are found by the palette, with their folders, named by workspace", async () => {
    const roadmaps = await createFolder(ada, {
      name: "Roadmaps",
      workspaceId: team,
    });
    await teamPrompt({ title: "Quarterly roadmap", folderId: roadmaps.id });

    const results = await paletteResults(grace, "roadmap");
    expect(results.prompts).toEqual([
      expect.objectContaining({
        title: "Quarterly roadmap",
        folder: "Roadmaps",
        workspace: "Design team",
      }),
    ]);
    expect(results.folders).toEqual([
      { id: roadmaps.id, path: "Roadmaps", workspace: "Design team" },
    ]);
    expect(await paletteResults(linus, "roadmap")).toEqual({
      prompts: [],
      folders: [],
    });
  });

  it("say which workspace they're in", async () => {
    const briefs = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const shared = await teamPrompt({ folderId: briefs.id });
    const workspace = { id: team, name: "Design team" };
    expect((await getPrompt(grace, shared.id))?.workspace).toEqual(workspace);
    expect((await getFolderDetails(grace, briefs.id))?.workspace).toEqual(
      workspace,
    );
    const own = await createPrompt(grace, { title: "Mine", body: "x" });
    expect((await getPrompt(grace, own.id))?.workspace).toBeNull();
  });
});

describe("listLibraries", () => {
  it("lists the user's own library, then their workspaces with who's in them", async () => {
    const { id: archive } = await createWorkspace(grace, { name: "Archive" });
    // Someone with no name joins: counted, but not named.
    const nameless = await prisma.user.create({
      data: { email: `library-${randomUUID()}@example.test` },
    });
    userIds.push(nameless.id);
    await acceptInvite(nameless.id, (await createInvite(ada, team)).token);
    const briefs = await createFolder(ada, {
      name: "Briefs",
      workspaceId: team,
    });
    const mine = await createFolder(grace, { name: "Mine" });

    expect(await listLibraries(grace)).toEqual([
      {
        workspaceId: null,
        name: "Your library",
        memberCount: 1,
        otherMembers: [],
        folders: [{ id: mine.id, path: "Mine" }],
      },
      {
        workspaceId: archive,
        name: "Archive",
        memberCount: 1,
        otherMembers: [],
        folders: [],
      },
      {
        workspaceId: team,
        name: "Design team",
        memberCount: 3,
        otherMembers: ["Ada"],
        folders: [{ id: briefs.id, path: "Briefs" }],
      },
    ]);
    expect(await listLibraries(linus)).toEqual([
      expect.objectContaining({ workspaceId: null, folders: [] }),
    ]);
  });
});
