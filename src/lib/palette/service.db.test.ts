import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";
import { createFolder } from "@/lib/folders/service";
import { createPrompt, deletePrompt } from "@/lib/prompts/service";

import { PALETTE_LIMITS, paletteResults } from "./service";

// Runs against the test database (see vitest.config.mts). Every test gets a new
// user with an empty library.

const userIds: string[] = [];
let owner: string;

async function createUser() {
  const user = await prisma.user.create({
    data: {
      name: "Palette tester",
      email: `palette-${randomUUID()}@example.test`,
    },
  });
  userIds.push(user.id);
  return user.id;
}

beforeEach(async () => {
  owner = await createUser();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe("paletteResults", () => {
  it("shows the most recently updated prompts and no folders with no search", async () => {
    await createFolder(owner, { name: "Work" });
    for (let n = 1; n <= PALETTE_LIMITS.prompts + 1; n++) {
      await createPrompt(owner, { title: `Prompt ${n}`, body: "Text" });
    }
    const results = await paletteResults(owner, "  ");
    expect(results.folders).toEqual([]);
    expect(results.prompts).toHaveLength(PALETTE_LIMITS.prompts);
    expect(results.prompts[0]).toMatchObject({
      title: `Prompt ${PALETTE_LIMITS.prompts + 1}`,
      body: "Text",
      folder: null,
    });
  });

  it("finds prompts by the start of words, with their text and folder", async () => {
    const work = await createFolder(owner, { name: "Work" });
    await createPrompt(owner, {
      title: "Summarize meeting notes",
      body: "Summarize {{notes}}",
      folderId: work.id,
    });
    await createPrompt(owner, { title: "Plan my week", body: "Plan" });
    const trashed = await createPrompt(owner, {
      title: "Summary draft",
      body: "Gone",
    });
    await deletePrompt(owner, trashed.id);

    const results = await paletteResults(owner, "summ");
    expect(results.prompts).toEqual([
      {
        id: expect.any(String),
        title: "Summarize meeting notes",
        body: "Summarize {{notes}}",
        folder: "Work",
        workspace: null,
      },
    ]);
  });

  it("finds folders with every word in their path, their own name first", async () => {
    const work = await createFolder(owner, { name: "Work" });
    await createFolder(owner, { name: "Emails", parentId: work.id });
    const email = await createFolder(owner, { name: "Email drafts" });
    await createFolder(owner, { name: "Old", parentId: email.id });

    expect((await paletteResults(owner, "email")).folders).toEqual([
      { id: expect.any(String), path: "Work / Emails", workspace: null },
      { id: expect.any(String), path: "Email drafts", workspace: null },
      { id: expect.any(String), path: "Email drafts / Old", workspace: null },
    ]);
    expect(
      (await paletteResults(owner, "work emails")).folders.map((f) => f.path),
    ).toEqual(["Work / Emails"]);
  });

  it("only searches the owner's library", async () => {
    const other = await createUser();
    await createFolder(other, { name: "Secret" });
    await createPrompt(other, { title: "Secret prompt", body: "Hidden" });
    expect(await paletteResults(owner, "secret")).toEqual({
      prompts: [],
      folders: [],
    });
  });
});
