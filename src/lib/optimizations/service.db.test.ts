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
  updatePrompt,
} from "@/lib/prompts/service";

import { OPTIMIZE_MAX_LENGTH } from "./schemas";
import { optimizePromptVersion } from "./service";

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
});

afterEach(async () => {
  vi.restoreAllMocks();
  await prisma.optimizationRun.deleteMany({ where: { promptId } });
});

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
      "shorter",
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

    const outcome = await optimizePromptVersion(
      ownerId,
      promptId,
      undefined,
      claude,
    );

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

    const outcome = await optimizePromptVersion(
      ownerId,
      promptId,
      undefined,
      claude,
    );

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
      await optimizePromptVersion(ownerId, promptId, undefined, claude),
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
      await optimizePromptVersion(ownerId, promptId, undefined, claude),
    ).toMatchObject({ ok: true, data: { addedVariables: ["{{sender}}"] } });
  });

  it("says when Claude refused, and saves nothing", async () => {
    const { claude } = fakeClaude(
      message({
        stop_reason: "refusal",
        stop_details: { type: "refusal", category: "cyber", explanation: null },
      } as unknown as Partial<BetaMessage>),
    );

    expect(
      await optimizePromptVersion(ownerId, promptId, undefined, claude),
    ).toEqual({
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

    expect(
      await optimizePromptVersion(ownerId, promptId, undefined, claude),
    ).toEqual({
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

    const outcome = await optimizePromptVersion(
      ownerId,
      long.id,
      undefined,
      claude,
    );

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
      optimizePromptVersion(otherId, promptId, undefined, claude),
    ).rejects.toThrow(PromptNotFoundError);

    const trashed = await createPrompt(ownerId, { title: "Old", body: "Old." });
    await deletePrompt(ownerId, trashed.id);
    await expect(
      optimizePromptVersion(ownerId, trashed.id, undefined, claude),
    ).rejects.toThrow(PromptNotFoundError);
    expect(stream).not.toHaveBeenCalled();
  });
});
