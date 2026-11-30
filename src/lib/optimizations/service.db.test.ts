import { randomUUID } from "node:crypto";

import type Anthropic from "@anthropic-ai/sdk";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { CLAUDE_ERROR_MESSAGES, type ClaudeClient } from "@/lib/ai/claude";
import { prisma } from "@/lib/db";
import {
  createPrompt,
  deletePrompt,
  PromptNotFoundError,
  restoreVersion,
  updatePrompt,
} from "@/lib/prompts/service";

import { OPTIMIZE_MAX_LENGTH } from "./schemas";
import {
  acceptOptimization,
  discardOptimization,
  getOptimization,
  listOptimizations,
  type OptimizeOutcome,
  optimizePromptVersion,
} from "./service";

// Runs against the test database, with Claude mocked: each test says what
// Claude answers.

type BetaMessage = Anthropic.Beta.BetaMessage;
type StreamParams = { messages: { content: string }[] };

/** A finished message from Claude. */
function message(overrides: Partial<BetaMessage> = {}): BetaMessage {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [],
    stop_reason: "end_turn",
    stop_sequence: null,
    stop_details: null,
    usage: {
      input_tokens: 300,
      output_tokens: 900,
      cache_creation_input_tokens: 1200,
      cache_read_input_tokens: 0,
      iterations: null,
    },
    ...overrides,
  } as BetaMessage;
}

/** Claude's answer: an optimized prompt in the optimizer's JSON shape. */
const answer = (optimizedPrompt: string, summary = "Made it clearer.") =>
  message({
    content: [
      {
        type: "text",
        text: JSON.stringify({
          optimizedPrompt,
          summary,
          changes: [
            { description: "Clarified the task", reason: "Less guessing." },
          ],
        }),
        citations: null,
      },
    ],
  } as Partial<BetaMessage>);

/** A stand-in for the SDK client that gives these answers, in order. */
function fakeClaude(...answers: BetaMessage[]) {
  const stream = vi.fn<
    (params: StreamParams) => { finalMessage: () => Promise<BetaMessage> }
  >(() => {
    const next = answers.shift();
    if (!next) throw new Error("No more answers.");
    return { finalMessage: () => Promise.resolve(next) };
  });
  const claude = {
    client: { beta: { messages: { stream } } } as unknown as Anthropic,
    model: "claude-opus-5-5",
  } satisfies ClaudeClient;
  /** The user's turn in each request. */
  const sent = () =>
    stream.mock.calls.map(([params]) => params.messages[0]?.content ?? "");
  return { claude, stream, sent };
}

let ownerId: string;
let otherId: string;
let promptId: string;
let currentVersionId: string;

const BODY = "Write a follow-up email to {{name}} about {{topic}}.";

beforeAll(async () => {
  const [owner, other] = await Promise.all(
    ["Olive", "Oscar"].map((name) =>
      prisma.user.create({
        data: { name, email: `${name}-${randomUUID()}@example.test` },
      }),
    ),
  );
  ownerId = owner!.id;
  otherId = other!.id;
  const prompt = await createPrompt(ownerId, {
    title: "Follow-up",
    body: "Write an email to {{name}}.",
    description: "After a client call.",
  });
  promptId = prompt.id;
  // Version 2 is the current one.
  await updatePrompt(ownerId, promptId, { body: BODY });
  currentVersionId = (await prisma.promptVersion.findFirstOrThrow({
    where: { promptId, version: 2 },
  }))!.id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherId] } } });
  await prisma.$disconnect();
});

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  // Every call is recorded and counts toward the daily limit.
  vi.stubEnv("AI_DAILY_LIMIT", "1000");
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await prisma.optimizationRun.deleteMany({ where: { promptId } });
  await prisma.aiCall.deleteMany({ where: { userId: ownerId } });
});

const calls = () =>
  prisma.aiCall.findMany({
    where: { userId: ownerId },
    orderBy: { createdAt: "asc" },
  });

/** The ID of the run an optimization saved. */
function runIdOf(outcome: OptimizeOutcome): string {
  if (!outcome.ok) throw new Error(`Optimizing failed: ${outcome.error}`);
  return outcome.data.id;
}

const runs = () =>
  prisma.optimizationRun.findMany({
    where: { promptId },
    orderBy: { createdAt: "asc" },
  });

describe("optimizePromptVersion", () => {
  it("optimizes the current version and saves a pending run", async () => {
    const optimized =
      "Write a short follow-up email to {{name}} recapping {{topic}}.";
    const { claude, sent } = fakeClaude(answer(optimized));

    const outcome = await optimizePromptVersion(
      ownerId,
      promptId,
      { goal: "shorter" },
      claude,
    );

    expect(outcome).toMatchObject({
      ok: true,
      data: {
        promptId,
        inputVersion: 2,
        goal: "shorter",
        optimizedPrompt: optimized,
        summary: "Made it clearer.",
        changes: [
          { description: "Clarified the task", reason: "Less guessing." },
        ],
        model: "claude-opus-5-5",
        // Cache writes count as input.
        usage: { inputTokens: 1500, outputTokens: 900, cachedTokens: 0 },
        lostVariables: [],
        addedVariables: [],
      },
    });
    // Claude got the current version, its title and description, and the goal.
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toContain(`<prompt>\n${BODY}\n</prompt>`);
    expect(sent()[0]).toContain("<title>Follow-up</title>");
    expect(sent()[0]).toContain(
      "<description>After a client call.</description>",
    );
    expect(sent()[0]).toContain("<goal>shorter</goal>");

    const [run] = await runs();
    expect(run).toMatchObject({
      ownerId,
      inputVersionId: currentVersionId,
      resultVersionId: null,
      goal: "shorter",
      optimizedBody: optimized,
      summary: "Made it clearer.",
      changes: [
        { description: "Clarified the task", reason: "Less guessing." },
      ],
      model: "claude-opus-5-5",
      inputTokens: 1500,
      outputTokens: 900,
      cachedTokens: 0,
      status: "PENDING",
    });
    expect(outcome.ok && outcome.data.id).toBe(run!.id);
  });

  it("tries once more when a variable is lost, naming it", async () => {
    const kept = "Email {{name}} a recap of {{topic}}.";
    const { claude, sent } = fakeClaude(
      answer("Email {{name}} a recap of the meeting."),
      answer(kept),
    );

    const outcome = await optimizePromptVersion(ownerId, promptId, {}, claude);

    expect(sent()).toHaveLength(2);
    expect(sent()[0]).not.toContain("Keep each of these");
    expect(sent()[1]).toContain(
      "Keep each of these exactly as written: {{topic}}",
    );
    expect(outcome).toMatchObject({
      ok: true,
      data: {
        optimizedPrompt: kept,
        lostVariables: [],
        goal: null,
        // Both tries count.
        usage: { inputTokens: 3000, outputTokens: 1800 },
      },
    });
    expect((await runs()).map((run) => run.optimizedBody)).toEqual([kept]);
  });

  it("says which variables are lost when the second try loses them too", async () => {
    const lossy = "Email {{name}} a recap.";
    const { claude } = fakeClaude(answer(lossy), answer(lossy));

    const outcome = await optimizePromptVersion(ownerId, promptId, {}, claude);

    expect(outcome).toMatchObject({
      ok: true,
      data: { optimizedPrompt: lossy, lostVariables: ["{{topic}}"] },
    });
    // Saved anyway, for the user to accept, edit or discard.
    expect(await runs()).toHaveLength(1);
  });

  it("keeps the first answer, with its warning, if the second try fails", async () => {
    const lossy = "Email {{name}} a recap.";
    const { claude } = fakeClaude(
      answer(lossy),
      message({ stop_reason: "refusal" }),
    );

    expect(
      await optimizePromptVersion(ownerId, promptId, {}, claude),
    ).toMatchObject({
      ok: true,
      data: { optimizedPrompt: lossy, lostVariables: ["{{topic}}"] },
    });
  });

  it("says when new variables were added", async () => {
    const { claude } = fakeClaude(
      answer(
        "Write a follow-up email to {{name}} about {{topic}}, signed {{sender}}.",
      ),
    );
    expect(
      await optimizePromptVersion(ownerId, promptId, {}, claude),
    ).toMatchObject({ ok: true, data: { addedVariables: ["{{sender}}"] } });
  });

  it("says when Claude refused, and saves nothing", async () => {
    const { claude } = fakeClaude(
      message({
        stop_reason: "refusal",
        stop_details: { type: "refusal", category: "cyber", explanation: null },
      } as unknown as Partial<BetaMessage>),
    );

    expect(await optimizePromptVersion(ownerId, promptId, {}, claude)).toEqual({
      ok: false,
      error: "refused",
      message: CLAUDE_ERROR_MESSAGES.refused,
    });
    expect(await runs()).toHaveLength(0);
  });

  it("gives a clear error, and saves nothing, when the answer doesn't fit the shape", async () => {
    const { claude } = fakeClaude(
      message({
        content: [
          { type: "text", text: '{"summary": "Oops"}', citations: null },
        ],
      } as Partial<BetaMessage>),
    );

    expect(await optimizePromptVersion(ownerId, promptId, {}, claude)).toEqual({
      ok: false,
      error: "failed",
      message: CLAUDE_ERROR_MESSAGES.failed,
    });
    expect(await runs()).toHaveLength(0);
  });

  it("turns down a prompt over the length limit without asking Claude", async () => {
    const long = await createPrompt(ownerId, {
      title: "Long",
      body: "x".repeat(OPTIMIZE_MAX_LENGTH + 1),
    });
    const { claude, stream } = fakeClaude(answer("unused"));

    const outcome = await optimizePromptVersion(ownerId, long.id, {}, claude);

    expect(outcome).toEqual({
      ok: false,
      error: "too_long",
      message:
        "This prompt is 12,001 characters long, and the optimizer takes up to 12,000. Shorten it, or optimize it in parts.",
    });
    expect(stream).not.toHaveBeenCalled();
  });

  it("only optimizes the owner's prompts, not in the trash", async () => {
    const { claude, stream } = fakeClaude(answer("unused"));
    await expect(
      optimizePromptVersion(otherId, promptId, {}, claude),
    ).rejects.toThrow(PromptNotFoundError);

    const trashed = await createPrompt(ownerId, { title: "Old", body: "Old." });
    await deletePrompt(ownerId, trashed.id);
    await expect(
      optimizePromptVersion(ownerId, trashed.id, {}, claude),
    ).rejects.toThrow(PromptNotFoundError);
    expect(stream).not.toHaveBeenCalled();
  });
});

describe("getOptimization", () => {
  it("gives the run with the version it started from and the prompt now", async () => {
    const lossy = "Email {{name}} a recap, signed {{sender}}.";
    const { claude } = fakeClaude(answer(lossy), answer(lossy));
    const runId = runIdOf(
      await optimizePromptVersion(
        ownerId,
        promptId,
        { goal: "shorter" },
        claude,
      ),
    );

    expect(await getOptimization(ownerId, promptId, runId)).toMatchObject({
      id: runId,
      promptId,
      inputVersion: 2,
      goal: "shorter",
      optimizedPrompt: lossy,
      summary: "Made it clearer.",
      changes: [
        { description: "Clarified the task", reason: "Less guessing." },
      ],
      status: "PENDING",
      original: { title: "Follow-up", body: BODY },
      prompt: { title: "Follow-up", currentVersion: 2 },
      lostVariables: ["{{topic}}"],
      addedVariables: ["{{sender}}"],
    });
  });

  it("says when the prompt has moved on to a newer version", async () => {
    const prompt = await createPrompt(ownerId, {
      title: "Draft",
      body: "Say hi.",
    });
    const { claude } = fakeClaude(answer("Say hello."));
    const runId = runIdOf(
      await optimizePromptVersion(ownerId, prompt.id, {}, claude),
    );
    await updatePrompt(ownerId, prompt.id, {
      title: "Greeting",
      body: "Say hi, warmly.",
    });

    expect(await getOptimization(ownerId, prompt.id, runId)).toMatchObject({
      inputVersion: 1,
      original: { title: "Draft", body: "Say hi." },
      prompt: { title: "Greeting", currentVersion: 2 },
    });
  });

  it("only finds the owner's runs, under their own prompt", async () => {
    const { claude } = fakeClaude(answer(BODY));
    const runId = runIdOf(
      await optimizePromptVersion(ownerId, promptId, {}, claude),
    );
    const elsewhere = await createPrompt(ownerId, {
      title: "Other",
      body: "Other.",
    });

    expect(await getOptimization(otherId, promptId, runId)).toBeNull();
    expect(await getOptimization(ownerId, elsewhere.id, runId)).toBeNull();
    expect(await getOptimization(ownerId, promptId, "missing")).toBeNull();
  });

  it("hides runs for a prompt in the trash", async () => {
    const prompt = await createPrompt(ownerId, { title: "Old", body: "Old." });
    const { claude } = fakeClaude(answer("Older."));
    const runId = runIdOf(
      await optimizePromptVersion(ownerId, prompt.id, {}, claude),
    );
    await deletePrompt(ownerId, prompt.id);

    expect(await getOptimization(ownerId, prompt.id, runId)).toBeNull();
  });

  it("shows saved changes it can't read as none", async () => {
    const { claude } = fakeClaude(answer(BODY));
    const runId = runIdOf(
      await optimizePromptVersion(ownerId, promptId, {}, claude),
    );
    await prisma.optimizationRun.update({
      where: { id: runId },
      data: { changes: { not: "a list" } },
    });

    expect(await getOptimization(ownerId, promptId, runId)).toMatchObject({
      changes: [],
    });
  });
});

/** A new prompt of the owner's, with a pending suggestion for it. */
async function promptWithSuggestion(
  optimized = "Say hello, warmly.",
  summary = "Made it warmer.",
) {
  const prompt = await createPrompt(ownerId, {
    title: "Greeting",
    body: "Say hi.",
  });
  const { claude } = fakeClaude(answer(optimized, summary));
  const runId = runIdOf(
    await optimizePromptVersion(ownerId, prompt.id, {}, claude),
  );
  return { promptId: prompt.id, runId };
}

const runOf = (id: string) =>
  prisma.optimizationRun.findUniqueOrThrow({ where: { id } });

const versionsOf = (promptId: string) =>
  prisma.promptVersion.findMany({
    where: { promptId },
    orderBy: { version: "asc" },
  });

describe("acceptOptimization", () => {
  it("saves the suggestion as a new version, which restoring undoes", async () => {
    const { promptId, runId } = await promptWithSuggestion();

    expect(await acceptOptimization(ownerId, promptId, runId)).toEqual({
      ok: true,
      data: { version: 2, changed: true },
    });

    const versions = await versionsOf(promptId);
    expect(versions[1]).toMatchObject({
      version: 2,
      title: "Greeting",
      body: "Say hello, warmly.",
      source: "OPTIMIZED",
      note: "Made it warmer.",
    });
    expect(
      await prisma.prompt.findUniqueOrThrow({ where: { id: promptId } }),
    ).toMatchObject({ title: "Greeting", body: "Say hello, warmly." });
    expect(await runOf(runId)).toMatchObject({
      status: "ACCEPTED",
      resultVersionId: versions[1]!.id,
    });
    expect(await getOptimization(ownerId, promptId, runId)).toMatchObject({
      status: "ACCEPTED",
      resultVersion: 2,
    });

    expect(await restoreVersion(ownerId, promptId, 1)).toEqual({
      version: 3,
      restored: true,
    });
    expect(
      await prisma.prompt.findUniqueOrThrow({ where: { id: promptId } }),
    ).toMatchObject({ body: "Say hi." });
  });

  it("can't accept a suggestion twice, or once it's discarded", async () => {
    const first = await promptWithSuggestion();
    await acceptOptimization(ownerId, first.promptId, first.runId);
    expect(
      await acceptOptimization(ownerId, first.promptId, first.runId),
    ).toEqual({ ok: false, error: "decided", status: "ACCEPTED" });
    expect(await versionsOf(first.promptId)).toHaveLength(2);

    const second = await promptWithSuggestion();
    await discardOptimization(ownerId, second.promptId, second.runId);
    expect(
      await acceptOptimization(ownerId, second.promptId, second.runId),
    ).toEqual({ ok: false, error: "decided", status: "DISCARDED" });
    expect(await versionsOf(second.promptId)).toHaveLength(1);
  });

  it("only accepts the owner's suggestions, under their prompt, not in the trash", async () => {
    const { promptId: suggestionPromptId, runId } =
      await promptWithSuggestion();
    const notFound = { ok: false, error: "not_found" };

    expect(
      await acceptOptimization(otherId, suggestionPromptId, runId),
    ).toEqual(notFound);
    expect(await acceptOptimization(ownerId, promptId, runId)).toEqual(
      notFound,
    );
    await deletePrompt(ownerId, suggestionPromptId);
    expect(
      await acceptOptimization(ownerId, suggestionPromptId, runId),
    ).toEqual(notFound);
    expect(await runOf(runId)).toMatchObject({ status: "PENDING" });
  });

  it("counts as accepted, without a new version, when the prompt already has that text", async () => {
    const { promptId, runId } = await promptWithSuggestion("Say hi.");

    expect(await acceptOptimization(ownerId, promptId, runId)).toEqual({
      ok: true,
      data: { version: 1, changed: false },
    });
    expect(await versionsOf(promptId)).toHaveLength(1);
    expect(await runOf(runId)).toMatchObject({
      status: "ACCEPTED",
      resultVersionId: null,
    });
  });

  it("shortens a long summary to fit in the version's note", async () => {
    const { promptId, runId } = await promptWithSuggestion(
      "Say hello.",
      "Warmer. ".repeat(60),
    );

    await acceptOptimization(ownerId, promptId, runId);

    const note = (await versionsOf(promptId))[1]!.note!;
    expect(note).toHaveLength(300);
    expect(note.endsWith("…")).toBe(true);
  });
});

describe("discardOptimization", () => {
  it("marks the suggestion discarded and leaves the prompt as it was", async () => {
    const { promptId, runId } = await promptWithSuggestion();
    const before = await prisma.prompt.findUniqueOrThrow({
      where: { id: promptId },
    });

    expect(await discardOptimization(ownerId, promptId, runId)).toEqual({
      ok: true,
    });

    expect(await runOf(runId)).toMatchObject({
      status: "DISCARDED",
      resultVersionId: null,
    });
    expect(
      await prisma.prompt.findUniqueOrThrow({ where: { id: promptId } }),
    ).toEqual(before);
    expect(await versionsOf(promptId)).toHaveLength(1);
  });

  it("can't discard a suggestion that's already decided", async () => {
    const { promptId, runId } = await promptWithSuggestion();
    await acceptOptimization(ownerId, promptId, runId);

    expect(await discardOptimization(ownerId, promptId, runId)).toEqual({
      ok: false,
      error: "decided",
      status: "ACCEPTED",
    });
  });

  it("only discards the owner's suggestions", async () => {
    const { promptId, runId } = await promptWithSuggestion();

    expect(await discardOptimization(otherId, promptId, runId)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await runOf(runId)).toMatchObject({ status: "PENDING" });
  });
});

describe("trying again", () => {
  it("discards the suggestion it replaces once the new one is saved", async () => {
    const { promptId, runId } = await promptWithSuggestion();
    const { claude } = fakeClaude(answer("Say hello."));

    const newRunId = runIdOf(
      await optimizePromptVersion(
        ownerId,
        promptId,
        { goal: "shorter", replaces: runId },
        claude,
      ),
    );

    expect(await runOf(runId)).toMatchObject({ status: "DISCARDED" });
    expect(await runOf(newRunId)).toMatchObject({
      status: "PENDING",
      goal: "shorter",
    });
  });

  it("keeps the old suggestion if the new try fails", async () => {
    const { promptId, runId } = await promptWithSuggestion();
    const { claude } = fakeClaude(message({ stop_reason: "refusal" }));

    await optimizePromptVersion(ownerId, promptId, { replaces: runId }, claude);

    expect(await runOf(runId)).toMatchObject({ status: "PENDING" });
  });

  it("leaves a suggestion that's already decided as it was", async () => {
    const { promptId, runId } = await promptWithSuggestion();
    await acceptOptimization(ownerId, promptId, runId);
    const { claude } = fakeClaude(answer("Say hello there."));

    await optimizePromptVersion(ownerId, promptId, { replaces: runId }, claude);

    expect(await runOf(runId)).toMatchObject({ status: "ACCEPTED" });
  });
});

describe("saving a suggestion from the editor", () => {
  it("accepts it, as a version marked as optimized", async () => {
    const { promptId, runId } = await promptWithSuggestion();

    await updatePrompt(ownerId, promptId, {
      body: "Say hello, warmly and briefly.",
      note: "Made it warmer.",
      optimizationId: runId,
    });

    const versions = await versionsOf(promptId);
    expect(versions[1]).toMatchObject({
      body: "Say hello, warmly and briefly.",
      source: "OPTIMIZED",
      note: "Made it warmer.",
    });
    expect(await runOf(runId)).toMatchObject({
      status: "ACCEPTED",
      resultVersionId: versions[1]!.id,
    });
  });

  it("is an ordinary edit once the suggestion is decided", async () => {
    const { promptId, runId } = await promptWithSuggestion();
    await discardOptimization(ownerId, promptId, runId);

    await updatePrompt(ownerId, promptId, {
      body: "Say hello.",
      optimizationId: runId,
    });

    expect((await versionsOf(promptId))[1]).toMatchObject({
      source: "MANUAL",
    });
    expect(await runOf(runId)).toMatchObject({
      status: "DISCARDED",
      resultVersionId: null,
    });
  });

  it("doesn't accept a suggestion for another prompt", async () => {
    const other = await promptWithSuggestion();
    const { promptId } = await promptWithSuggestion();

    await updatePrompt(ownerId, promptId, {
      body: "Say hello.",
      optimizationId: other.runId,
    });

    expect((await versionsOf(promptId))[1]).toMatchObject({
      source: "MANUAL",
    });
    expect(await runOf(other.runId)).toMatchObject({ status: "PENDING" });
  });
});

describe("listOptimizations", () => {
  it("lists a prompt's runs newest first, with what became of each", async () => {
    const { promptId, runId: first } = await promptWithSuggestion(
      "Say hello.",
      "First try.",
    );
    await discardOptimization(ownerId, promptId, first);
    const { claude } = fakeClaude(answer("Say hello, warmly.", "Second try."));
    const second = runIdOf(
      await optimizePromptVersion(
        ownerId,
        promptId,
        { goal: "warmer" },
        claude,
      ),
    );
    await acceptOptimization(ownerId, promptId, second);
    const { claude: again } = fakeClaude(answer("Hello!", "Third try."));
    const third = runIdOf(
      await optimizePromptVersion(ownerId, promptId, {}, again),
    );

    expect(await listOptimizations(ownerId, promptId)).toEqual({
      prompt: { title: "Greeting" },
      runs: [
        {
          id: third,
          goal: null,
          summary: "Third try.",
          status: "PENDING",
          model: "claude-opus-5-5",
          inputVersion: 2,
          resultVersion: null,
          createdAt: expect.any(Date),
        },
        expect.objectContaining({
          id: second,
          goal: "warmer",
          status: "ACCEPTED",
          inputVersion: 1,
          resultVersion: 2,
        }),
        expect.objectContaining({
          id: first,
          status: "DISCARDED",
          resultVersion: null,
        }),
      ],
      total: 3,
    });
  });

  it("can list just the latest few, and still says how many there are", async () => {
    const { promptId } = await promptWithSuggestion();
    const { claude } = fakeClaude(answer("Say hello."), answer("Hello."));
    await optimizePromptVersion(ownerId, promptId, {}, claude);
    const latest = runIdOf(
      await optimizePromptVersion(ownerId, promptId, {}, claude),
    );

    const history = await listOptimizations(ownerId, promptId, { limit: 1 });

    expect(history?.runs.map((run) => run.id)).toEqual([latest]);
    expect(history?.total).toBe(3);
  });

  it("lists nothing for a prompt with no runs", async () => {
    const prompt = await createPrompt(ownerId, { title: "Quiet", body: "Hi." });
    expect(await listOptimizations(ownerId, prompt.id)).toEqual({
      prompt: { title: "Quiet" },
      runs: [],
      total: 0,
    });
  });

  it("only lists the owner's prompts, not in the trash", async () => {
    const { promptId } = await promptWithSuggestion();
    expect(await listOptimizations(otherId, promptId)).toBeNull();

    await deletePrompt(ownerId, promptId);
    expect(await listOptimizations(ownerId, promptId)).toBeNull();
  });
});

describe("usage", () => {
  it("records each call to Claude, both tries of a retry included", async () => {
    const lossy = "Email {{name}} a recap.";
    const { claude } = fakeClaude(answer(lossy), answer(lossy));

    await optimizePromptVersion(ownerId, promptId, {}, claude);

    const recorded = {
      feature: "optimize@v1",
      model: "claude-opus-5-5",
      outcome: "ok",
      inputTokens: 300,
      outputTokens: 900,
      cacheWriteTokens: 1200,
      cacheReadTokens: 0,
    };
    expect(await calls()).toEqual([
      expect.objectContaining(recorded),
      expect.objectContaining(recorded),
    ]);
  });

  it("records a refusal too", async () => {
    const { claude } = fakeClaude(message({ stop_reason: "refusal" }));

    await optimizePromptVersion(ownerId, promptId, {}, claude);

    expect(await calls()).toEqual([
      expect.objectContaining({ outcome: "refused", outputTokens: 900 }),
    ]);
  });

  it("stops at the daily limit, without asking Claude or saving a run", async () => {
    vi.stubEnv("AI_DAILY_LIMIT", "1");
    await prisma.aiCall.create({
      data: {
        userId: ownerId,
        feature: "test-run",
        model: "claude-opus-5-5",
        outcome: "ok",
      },
    });
    const { claude, stream } = fakeClaude(answer(BODY));

    expect(await optimizePromptVersion(ownerId, promptId, {}, claude)).toEqual({
      ok: false,
      error: "limited",
      message:
        "You've reached the limit of 1 AI request a day. You can make another in about 24 hours.",
    });
    expect(stream).not.toHaveBeenCalled();
    expect(await runs()).toHaveLength(0);
    expect(await calls()).toHaveLength(1);
  });
});
