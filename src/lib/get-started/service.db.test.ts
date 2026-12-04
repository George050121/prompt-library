import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";
import {
  createPrompt,
  deletePrompt,
  recordPromptUse,
  updatePrompt,
} from "@/lib/prompts/service";
import {
  acceptInvite,
  createInvite,
  createWorkspace,
} from "@/lib/workspaces/service";

import { getGetStartedState, setGetStartedHidden } from "./service";

// The Get started guide's steps (PRO-56). Runs against the test database.
// Every test gets new users, Ada and Grace, so each starts with nothing done.

const userIds: string[] = [];
let ada: string;
let grace: string;

async function newUser(name: string) {
  const user = await prisma.user.create({
    data: { name, email: `get-started-${randomUUID()}@example.test` },
  });
  userIds.push(user.id);
  return user.id;
}

beforeEach(async () => {
  ada = await newUser("Ada");
  grace = await newUser("Grace");
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.workspace.deleteMany({ where: { members: { none: {} } } });
  await prisma.$disconnect();
});

const prompt = (userId: string, body = "Write about {{topic}}.") =>
  createPrompt(userId, { title: "Blog post", body });

describe("getGetStartedState", () => {
  it("has nothing done and nothing to try for a new user", async () => {
    expect(await getGetStartedState(ada)).toEqual({
      hidden: false,
      done: {
        add: false,
        use: false,
        improve: false,
        version: false,
        share: false,
      },
      tryPrompt: null,
    });
  });

  it("counts a prompt in their library, and offers it to try", async () => {
    const { id } = await prompt(ada);

    const state = await getGetStartedState(ada);
    expect(state.done.add).toBe(true);
    expect(state.tryPrompt).toEqual({ id, title: "Blog post" });
    // Someone else's library doesn't count.
    expect((await getGetStartedState(grace)).done.add).toBe(false);
  });

  it("offers the newest prompt with fields to fill in, then the newest", async () => {
    const withFields = await prompt(ada, "Summarize {{text}}.");
    await createPrompt(ada, { title: "Plain", body: "Say hello." });

    expect((await getGetStartedState(ada)).tryPrompt?.id).toBe(withFields.id);

    await deletePrompt(ada, withFields.id);
    expect((await getGetStartedState(ada)).tryPrompt?.title).toBe("Plain");
  });

  it("counts a use of one of their prompts, not of someone else's", async () => {
    const { id } = await prompt(ada);
    await prompt(grace);
    await recordPromptUse(ada, id);

    expect((await getGetStartedState(ada)).done.use).toBe(true);
    expect((await getGetStartedState(grace)).done.use).toBe(false);
  });

  it("counts a test run or an optimization as improving with Claude", async () => {
    await prisma.aiCall.create({
      data: { userId: ada, feature: "test-run", model: "m", outcome: "ok" },
    });
    expect((await getGetStartedState(ada)).done.improve).toBe(true);

    // Other features' calls don't count; an optimization run does.
    await prisma.aiCall.create({
      data: {
        userId: grace,
        feature: "optimize@v1",
        model: "m",
        outcome: "ok",
      },
    });
    expect((await getGetStartedState(grace)).done.improve).toBe(false);
    const { id: graceId } = await prompt(grace);
    const version = await prisma.promptVersion.findFirstOrThrow({
      where: { promptId: graceId },
    });
    await prisma.optimizationRun.create({
      data: {
        ownerId: grace,
        promptId: graceId,
        inputVersionId: version.id,
        optimizedBody: "Better",
        summary: "Clearer",
        changes: [],
        model: "m",
      },
    });
    expect((await getGetStartedState(grace)).done.improve).toBe(true);
  });

  it("counts a second version of one of their prompts", async () => {
    const { id } = await prompt(ada);
    expect((await getGetStartedState(ada)).done.version).toBe(false);

    await updatePrompt(ada, id, {
      title: "Blog post",
      body: "Write about {{topic}} in 300 words.",
    });
    expect((await getGetStartedState(ada)).done.version).toBe(true);
    expect((await getGetStartedState(grace)).done.version).toBe(false);
  });

  it("counts joining or making a workspace as sharing", async () => {
    const { id: team } = await createWorkspace(ada, { name: "Design team" });
    expect((await getGetStartedState(ada)).done.share).toBe(true);
    expect((await getGetStartedState(grace)).done.share).toBe(false);

    const { token } = await createInvite(ada, team);
    await acceptInvite(grace, token);
    expect((await getGetStartedState(grace)).done.share).toBe(true);
  });

  it("counts a prompt they made in a workspace, and its second version", async () => {
    const { id: team } = await createWorkspace(ada, { name: "Design team" });
    const { token } = await createInvite(ada, team);
    await acceptInvite(grace, token);
    const { id } = await createPrompt(grace, {
      title: "Team brief",
      body: "Brief for {{project}}.",
      workspaceId: team,
    });
    await updatePrompt(grace, id, {
      title: "Team brief",
      body: "A brief for {{project}}.",
    });

    const state = await getGetStartedState(grace);
    expect(state.done.add).toBe(true);
    expect(state.done.version).toBe(true);
    // Only prompts in their own library are offered to try.
    expect(state.tryPrompt).toBeNull();
  });
});

describe("setGetStartedHidden", () => {
  it("hides the guide for that user only, and shows it again", async () => {
    await setGetStartedHidden(ada, true);
    expect((await getGetStartedState(ada)).hidden).toBe(true);
    expect((await getGetStartedState(grace)).hidden).toBe(false);

    await setGetStartedHidden(ada, false);
    expect((await getGetStartedState(ada)).hidden).toBe(false);
  });
});
