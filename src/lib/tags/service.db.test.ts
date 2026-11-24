import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";
import { createPrompt, updatePrompt } from "@/lib/prompts/service";

import {
  deleteTag,
  listTags,
  mergeTags,
  renameTag,
  TagNotFoundError,
  TagRuleError,
} from "./service";

// Runs against the test database (see vitest.config.mts). Every test gets a new
// user with no tags.

const userIds: string[] = [];
let owner: string;

async function createUser() {
  const user = await prisma.user.create({
    data: { name: "Tag tester", email: `tags-${randomUUID()}@example.test` },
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

const tag = (name: string, ownerId = owner) =>
  prisma.tag.create({ data: { ownerId, name } });

const prompt = (tagIds: string[] = [], extra: object = {}) =>
  createPrompt(owner, { title: "A prompt", body: "Text", tagIds, ...extra });

const tagNames = async (promptId: string) =>
  (
    await prisma.promptTag.findMany({
      where: { promptId },
      select: { tag: { select: { name: true } } },
    })
  )
    .map((row) => row.tag.name)
    .sort();

describe("saving a prompt with new tags", () => {
  it("creates the tags it doesn't have yet and reuses the ones it does", async () => {
    const email = await tag("email");
    const created = await prompt([email.id], {
      newTags: ["follow-up", "email"],
    });
    expect(created.tags.map((t) => t.name)).toEqual(["email", "follow-up"]);
    expect(await prisma.tag.count({ where: { ownerId: owner } })).toBe(2);
  });

  it("adds new tags to a prompt's tags when only new ones are sent", async () => {
    const email = await tag("email");
    const created = await prompt([email.id]);
    const updated = await updatePrompt(owner, created.id, {
      newTags: ["urgent"],
    });
    expect(updated.tags.map((t) => t.name)).toEqual(["email", "urgent"]);
    // And replaces them when the whole list comes with them.
    const replaced = await updatePrompt(owner, created.id, {
      tagIds: [],
      newTags: ["later"],
    });
    expect(replaced.tags.map((t) => t.name)).toEqual(["later"]);
  });
});

describe("listTags", () => {
  it("lists the owner's tags by name with prompt counts, leaving out the trash", async () => {
    const seo = await tag("seo");
    const email = await tag("email");
    await prompt([seo.id, email.id]);
    await prompt([email.id]);
    const trashed = await prompt([email.id]);
    await prisma.prompt.update({
      where: { id: trashed.id },
      data: { deletedAt: new Date() },
    });
    await tag("theirs", await createUser());

    expect(
      (await listTags(owner)).map(({ name, promptCount }) => [
        name,
        promptCount,
      ]),
    ).toEqual([
      ["email", 2],
      ["seo", 1],
    ]);
  });
});

describe("renameTag", () => {
  it("renames a tag, and says to merge when the name is taken", async () => {
    const email = await tag("email");
    await tag("mail");
    await expect(renameTag(owner, email.id, "e-mail")).resolves.toEqual({
      id: email.id,
      name: "e-mail",
    });
    const error = await renameTag(owner, email.id, "mail").catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(TagRuleError);
    expect(error).toMatchObject({
      field: "name",
      message: "There’s already a tag called #mail. Merge them instead.",
    });
  });

  it("can't rename another user's tag", async () => {
    const theirs = await tag("theirs", await createUser());
    await expect(renameTag(owner, theirs.id, "mine")).rejects.toThrow(
      TagNotFoundError,
    );
  });
});

describe("mergeTags", () => {
  it("moves a tag's prompts to another tag and deletes it", async () => {
    const mail = await tag("mail");
    const email = await tag("email");
    const onlyMail = await prompt([mail.id]);
    const both = await prompt([mail.id, email.id]);

    expect(await mergeTags(owner, mail.id, email.id)).toEqual({ prompts: 2 });
    expect(await tagNames(onlyMail.id)).toEqual(["email"]);
    expect(await tagNames(both.id)).toEqual(["email"]);
    expect(await prisma.tag.count({ where: { id: mail.id } })).toBe(0);
    // Not counted as editing the prompts.
    const after = await prisma.prompt.findUniqueOrThrow({
      where: { id: onlyMail.id },
    });
    expect(after.updatedAt).toEqual(onlyMail.updatedAt);
  });

  it("won't merge a tag into itself or into someone else's tag", async () => {
    const mail = await tag("mail");
    const theirs = await tag("theirs", await createUser());
    await expect(mergeTags(owner, mail.id, mail.id)).rejects.toThrow(
      TagRuleError,
    );
    await expect(mergeTags(owner, mail.id, theirs.id)).rejects.toThrow(
      "That tag doesn't exist.",
    );
    await expect(mergeTags(owner, theirs.id, mail.id)).rejects.toThrow(
      TagNotFoundError,
    );
  });
});

describe("deleteTag", () => {
  it("takes the tag off its prompts and deletes it", async () => {
    const seo = await tag("seo");
    const email = await tag("email");
    const tagged = await prompt([seo.id, email.id]);

    expect(await deleteTag(owner, seo.id)).toEqual({ prompts: 1 });
    expect(await tagNames(tagged.id)).toEqual(["email"]);
    await expect(deleteTag(owner, seo.id)).rejects.toThrow(TagNotFoundError);
  });
});
