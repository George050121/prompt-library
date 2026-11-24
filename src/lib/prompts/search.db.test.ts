import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";
import { deleteTag, mergeTags, renameTag } from "@/lib/tags/service";

import { type ListPromptsInput, listPromptsSchema } from "./schemas";
import {
  createPrompt,
  deletePrompt,
  listPrompts,
  type PromptDTO,
  updatePrompt,
} from "./service";

// Full-text search (see searchPrompts and the full_text_search migration),
// against the test database. Each run creates its own users.

const users: string[] = [];

async function createUser(name: string) {
  const user = await prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${randomUUID()}@example.test` },
  });
  users.push(user.id);
  return user.id;
}

const search = (ownerId: string, text: string, params: ListPromptsInput = {}) =>
  listPrompts(ownerId, listPromptsSchema.parse({ ...params, search: text }));

const titles = async (
  ownerId: string,
  text: string,
  params: ListPromptsInput = {},
) => (await search(ownerId, text, params)).items.map((item) => item.title);

afterAll(async () => {
  // Deleting the users removes everything they own.
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

describe("searching prompts", () => {
  let owner: string;
  let folderId: string;
  let categoryId: string;
  let emailTag: string;
  let followUp: PromptDTO;

  beforeAll(async () => {
    owner = await createUser("Erin");
    folderId = (
      await prisma.folder.create({ data: { ownerId: owner, name: "Work" } })
    ).id;
    categoryId = (
      await prisma.category.create({
        data: { ownerId: owner, name: "Writing" },
      })
    ).id;
    emailTag = (
      await prisma.tag.create({ data: { ownerId: owner, name: "email" } })
    ).id;

    followUp = await createPrompt(owner, {
      title: "Follow-up email after a meeting",
      body: "Write a short, friendly follow-up to {{name}} that summarizes the meeting.",
      tagIds: [emailTag],
      folderId,
      categoryId,
      isFavorite: true,
    });
    await createPrompt(owner, {
      title: "Summarize meeting notes",
      body: "Turn these running notes into a summary with action items.",
      description: "For weekly team syncs",
    });
    await createPrompt(owner, {
      title: "Cold outreach",
      body: "Draft a first message to a potential client.",
      description: "Sales emails that get replies",
      tagIds: [emailTag],
      folderId,
    });
    await createPrompt(owner, {
      title: "Review a pull request",
      body: "Look for bugs and unclear names.",
      newTags: ["code-review"],
    });
    await createPrompt(owner, {
      title: "Weekly digest",
      body: "List what shipped.",
      newTags: ["summary"],
    });
    await createPrompt(owner, {
      title: "Client onboarding checklist",
      body: "Welcome steps for a new account.",
    });
    const trashed = await createPrompt(owner, {
      title: "Old email draft",
      body: "An email from last year.",
    });
    await deletePrompt(owner, trashed.id);

    // Someone else's prompt with the same words.
    const other = await createUser("Frank");
    await createPrompt(other, {
      title: "Email after a meeting",
      body: "A follow-up email.",
    });
  });

  it("finds prompts by words in the title, body, description or tags", async () => {
    expect(await titles(owner, "outreach")).toEqual(["Cold outreach"]);
    expect(await titles(owner, "bugs")).toEqual(["Review a pull request"]);
    expect(await titles(owner, "syncs")).toEqual(["Summarize meeting notes"]);
    expect(await titles(owner, "digest")).toEqual(["Weekly digest"]);
    // Only in a tag's name.
    expect(await titles(owner, "code")).toEqual(["Review a pull request"]);
  });

  it("finds other forms of a word, and words still being typed", async () => {
    // "emails" and "email" share a stem.
    expect(await titles(owner, "Emails")).toEqual([
      "Cold outreach",
      "Follow-up email after a meeting",
    ]);
    // "runn" isn't the start of "running"'s stem ("run"), but is of the word.
    expect(await titles(owner, "runn")).toEqual(["Summarize meeting notes"]);
    expect(await titles(owner, "summ")).toEqual(
      expect.arrayContaining([
        "Summarize meeting notes",
        "Weekly digest",
        "Follow-up email after a meeting",
      ]),
    );
  });

  it("needs every word, each in any of the fields", async () => {
    expect(await titles(owner, "email meeting")).toEqual([
      "Follow-up email after a meeting",
    ]);
    // A tag and the body.
    expect(await titles(owner, "email client")).toEqual(["Cold outreach"]);
    expect(await titles(owner, "email zebra")).toEqual([]);
  });

  it("leaves out common words, unless that's all there is", async () => {
    expect(await titles(owner, "notes for the meeting")).toEqual([
      "Summarize meeting notes",
    ]);
    // "the" alone finds words that start with it, such as "these".
    expect(await titles(owner, "the")).toEqual(
      expect.arrayContaining(["Summarize meeting notes"]),
    );
  });

  it("ranks matches in the title above matches in the body", async () => {
    expect(await titles(owner, "client")).toEqual([
      "Client onboarding checklist",
      "Cold outreach",
    ]);
  });

  it("says which words in each result matched", async () => {
    const [cold, followUpHit] = (await search(owner, "emails")).items;
    // The tag, and "emails" in the description.
    expect(cold?.matches).toEqual(expect.arrayContaining(["email", "emails"]));
    expect(followUpHit?.matches).toContain("email");
    expect(followUpHit?.matches).not.toContain("meeting");

    const [notes] = (await search(owner, "runn")).items;
    expect(notes?.matches).toContain("running");
  });

  it("only searches the owner's prompts outside the trash", async () => {
    const result = await search(owner, "email");
    // In the title, then in a tag and the description.
    expect(result.items.map((item) => item.title)).toEqual([
      "Follow-up email after a meeting",
      "Cold outreach",
    ]);
    expect(result.total).toBe(2);
  });

  it("searches within the filters", async () => {
    expect(await titles(owner, "email", { favoritesOnly: true })).toEqual([
      "Follow-up email after a meeting",
    ]);
    expect(await titles(owner, "email", { categoryId })).toEqual([
      "Follow-up email after a meeting",
    ]);
    expect(await titles(owner, "meeting", { folderId: null })).toEqual([
      "Summarize meeting notes",
    ]);
    expect(await titles(owner, "meeting", { tagIds: [emailTag] })).toEqual([
      "Follow-up email after a meeting",
    ]);
    expect(await titles(owner, "digest", { folderId })).toEqual([]);
  });

  it("pages through results and counts them all", async () => {
    const first = await search(owner, "email", { pageSize: 1 });
    const second = await search(owner, "email", { pageSize: 1, page: 2 });
    expect(first.items.map((item) => item.id)).toEqual([followUp.id]);
    expect(first).toMatchObject({ total: 2, hasMore: true });
    expect(second.items.map((item) => item.title)).toEqual(["Cold outreach"]);
    expect(second).toMatchObject({ total: 2, hasMore: false });
    // Past the end there's nothing, but still the count.
    expect(
      await search(owner, "email", { pageSize: 1, page: 3 }),
    ).toMatchObject({ items: [], total: 2 });
  });

  it("lists everything when the search has no words in it", async () => {
    const all = await listPrompts(owner, listPromptsSchema.parse({}));
    expect((await search(owner, "?!")).total).toBe(all.total);
  });
});

describe("keeping search up to date", () => {
  let owner: string;

  beforeAll(async () => {
    owner = await createUser("Grace");
  });

  it("follows edits to the title, description and body", async () => {
    const prompt = await createPrompt(owner, {
      title: "Translate a paragraph",
      body: "Into French.",
    });
    expect(await titles(owner, "french")).toEqual(["Translate a paragraph"]);

    await updatePrompt(owner, prompt.id, {
      title: "Rewrite a paragraph",
      body: "Make it shorter.",
      description: "For newsletters",
    });
    expect(await titles(owner, "french")).toEqual([]);
    expect(await titles(owner, "translate")).toEqual([]);
    expect(await titles(owner, "rewrite shorter newsletters")).toEqual([
      "Rewrite a paragraph",
    ]);
  });

  it("follows tags being added, renamed, merged and deleted", async () => {
    const prompt = await createPrompt(owner, {
      title: "Plan a launch",
      body: "Steps and owners.",
    });
    const tag = await prisma.tag.create({
      data: { ownerId: owner, name: "marketing" },
    });
    await updatePrompt(owner, prompt.id, { tagIds: [tag.id] });
    expect(await titles(owner, "marketing")).toEqual(["Plan a launch"]);

    await renameTag(owner, tag.id, "growth");
    expect(await titles(owner, "marketing")).toEqual([]);
    expect(await titles(owner, "growth")).toEqual(["Plan a launch"]);

    const target = await prisma.tag.create({
      data: { ownerId: owner, name: "campaigns" },
    });
    await mergeTags(owner, tag.id, target.id);
    expect(await titles(owner, "growth")).toEqual([]);
    expect(await titles(owner, "campaigns")).toEqual(["Plan a launch"]);

    await deleteTag(owner, target.id);
    expect(await titles(owner, "campaigns")).toEqual([]);
    expect(await titles(owner, "launch")).toEqual(["Plan a launch"]);
  });
});
