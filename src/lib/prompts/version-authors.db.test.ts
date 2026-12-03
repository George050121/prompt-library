import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";
import { importBundleSchema } from "@/lib/import-export/format";
import { importLibrary } from "@/lib/import-export/service";
import { acceptOptimization } from "@/lib/optimizations/service";
import {
  createPrompt,
  duplicatePrompt,
  getPromptDetails,
  getPromptHistory,
  restoreVersion,
  updatePrompt,
} from "@/lib/prompts/service";
import {
  acceptInvite,
  createInvite,
  createWorkspace,
} from "@/lib/workspaces/service";

// Who made each version (PRO-52). Runs against the test database. Every test
// gets new users: Ada makes the "Design team" workspace and Grace joins it.

const userIds: string[] = [];
let ada: string;
let grace: string;
let team: string;

async function newUser(name: string) {
  const user = await prisma.user.create({
    data: {
      name,
      email: `authors-${randomUUID()}@example.test`,
      image: `https://avatars.example.test/${name.toLowerCase()}.png`,
    },
  });
  userIds.push(user.id);
  return user.id;
}

beforeEach(async () => {
  ada = await newUser("Ada");
  grace = await newUser("Grace");
  ({ id: team } = await createWorkspace(ada, { name: "Design team" }));
  const { token } = await createInvite(ada, team);
  await acceptInvite(grace, token);
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.workspace.deleteMany({ where: { members: { none: {} } } });
  await prisma.$disconnect();
});

/** A prompt in the team's library, made by Ada. */
const teamPrompt = () =>
  createPrompt(ada, {
    title: "Team brief",
    body: "Write a brief about {{topic}}.",
    workspaceId: team,
  });

/** Each version's number and author, oldest first. */
async function authors(promptId: string) {
  const versions = await prisma.promptVersion.findMany({
    where: { promptId },
    orderBy: { version: "asc" },
    select: { version: true, source: true, authorId: true },
  });
  return versions.map(({ version, source, authorId }) => ({
    version,
    source,
    authorId,
  }));
}

/** A pending optimization of the prompt's current version, run by `ownerId`. */
async function pendingRun(promptId: string, ownerId: string, body: string) {
  const input = await prisma.promptVersion.findFirstOrThrow({
    where: { promptId },
    orderBy: { version: "desc" },
    select: { id: true },
  });
  return prisma.optimizationRun.create({
    data: {
      ownerId,
      promptId,
      inputVersionId: input.id,
      optimizedBody: body,
      summary: "Shorter.",
      changes: [],
      model: "claude-opus-5-5",
    },
  });
}

describe("each new version records who made it", () => {
  it("when created, saved and restored", async () => {
    const prompt = await teamPrompt();
    await updatePrompt(grace, prompt.id, { body: "Write a short brief." });
    // Saving only details, with the same text, makes no version.
    await updatePrompt(ada, prompt.id, { description: "For kickoffs" });
    await restoreVersion(ada, prompt.id, 1);

    expect(await authors(prompt.id)).toEqual([
      { version: 1, source: "MANUAL", authorId: ada },
      { version: 2, source: "MANUAL", authorId: grace },
      { version: 3, source: "RESTORED", authorId: ada },
    ]);
  });

  it("when an optimization is accepted, by whoever accepts it", async () => {
    const prompt = await teamPrompt();

    // Ada ran it; Grace accepts it.
    const run = await pendingRun(prompt.id, ada, "Write a brief.");
    expect(await acceptOptimization(grace, prompt.id, run.id)).toMatchObject({
      ok: true,
    });

    // Accepted from the editor, with changes.
    const edited = await pendingRun(prompt.id, grace, "Brief: {{topic}}.");
    await updatePrompt(ada, prompt.id, {
      body: "Brief on {{topic}}.",
      optimizationId: edited.id,
    });

    expect(await authors(prompt.id)).toEqual([
      { version: 1, source: "MANUAL", authorId: ada },
      { version: 2, source: "OPTIMIZED", authorId: grace },
      { version: 3, source: "OPTIMIZED", authorId: ada },
    ]);
  });

  it("when duplicated, by whoever made the copy", async () => {
    const prompt = await teamPrompt();
    const copy = await duplicatePrompt(grace, prompt.id);
    expect(await authors(copy.id)).toEqual([
      { version: 1, source: "MANUAL", authorId: grace },
    ]);
  });

  it("when imported, by whoever imports it, new or replaced", async () => {
    const bundle = (body: string) =>
      importBundleSchema.parse({
        prompts: [{ title: "From a file", body }],
      });
    await importLibrary(grace, bundle("Hello."), "skip", undefined, team);
    const imported = await prisma.prompt.findFirstOrThrow({
      where: { workspaceId: team, title: "From a file" },
      select: { id: true },
    });
    await importLibrary(
      ada,
      bundle("Hello again."),
      "replace",
      undefined,
      team,
    );

    expect(await authors(imported.id)).toEqual([
      { version: 1, source: "MANUAL", authorId: grace },
      { version: 2, source: "MANUAL", authorId: ada },
    ]);
  });
});

describe("history", () => {
  it("has each version's author, and says which library the prompt is in", async () => {
    const prompt = await teamPrompt();
    await updatePrompt(grace, prompt.id, { body: "Write a short brief." });

    const history = await getPromptHistory(ada, prompt.id);
    expect(history?.prompt.workspaceId).toBe(team);
    expect(history?.versions.map((version) => version.author)).toEqual([
      {
        id: grace,
        name: "Grace",
        image: "https://avatars.example.test/grace.png",
      },
      { id: ada, name: "Ada", image: "https://avatars.example.test/ada.png" },
    ]);
    expect(history?.selected.author?.id).toBe(grace);

    const own = await createPrompt(ada, { title: "Mine", body: "x" });
    expect((await getPromptHistory(ada, own.id))?.prompt.workspaceId).toBe(
      null,
    );
  });

  it("shows no author for versions made before authors were recorded", async () => {
    const prompt = await teamPrompt();
    await prisma.promptVersion.updateMany({
      where: { promptId: prompt.id },
      data: { authorId: null },
    });

    const history = await getPromptHistory(grace, prompt.id);
    expect(history?.versions[0]?.author).toBeNull();
    expect((await getPromptDetails(grace, prompt.id))?.lastEditor).toBeNull();
  });
});

describe("the prompt's page", () => {
  it("says who last edited a workspace's prompt", async () => {
    const prompt = await teamPrompt();
    expect((await getPromptDetails(grace, prompt.id))?.lastEditor).toEqual({
      id: ada,
      name: "Ada",
      image: "https://avatars.example.test/ada.png",
    });

    await updatePrompt(grace, prompt.id, { body: "Write a short brief." });
    expect((await getPromptDetails(ada, prompt.id))?.lastEditor?.id).toBe(
      grace,
    );
  });

  it("says nothing about it in the user's own library", async () => {
    const own = await createPrompt(ada, { title: "Mine", body: "x" });
    expect((await getPromptDetails(ada, own.id))?.lastEditor).toBeNull();
  });
});

describe("when an author deletes their account", () => {
  it("their versions stay, with no author", async () => {
    const prompt = await teamPrompt();
    await updatePrompt(grace, prompt.id, { body: "Write a short brief." });

    await prisma.user.delete({ where: { id: grace } });

    expect(await authors(prompt.id)).toEqual([
      { version: 1, source: "MANUAL", authorId: ada },
      { version: 2, source: "MANUAL", authorId: null },
    ]);
    const history = await getPromptHistory(ada, prompt.id);
    expect(history?.selected).toMatchObject({
      version: 2,
      body: "Write a short brief.",
      author: null,
    });
    expect((await getPromptDetails(ada, prompt.id))?.lastEditor).toBeNull();
  });
});
