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

import type { ClaudeClient } from "@/lib/ai/claude";
import { prisma } from "@/lib/db";
import {
  createPrompt,
  deletePrompt,
  updatePrompt,
} from "@/lib/prompts/service";

import type { TestRunEvent } from "./schemas";
import { runTest, testRunText } from "./service";

// Runs against the test database, with Claude mocked.

let ownerId: string;
let otherId: string;
let promptId: string;
let runId: string;

beforeAll(async () => {
  const [owner, other] = await Promise.all(
    ["Tess", "Theo"].map((name) =>
      prisma.user.create({
        data: { name, email: `${name}-${randomUUID()}@example.test` },
      }),
    ),
  );
  ownerId = owner!.id;
  otherId = other!.id;
  const prompt = await createPrompt(ownerId, {
    title: "Greeting",
    body: "Say hi to {{name}}.",
  });
  promptId = prompt.id;
  const version = await prisma.promptVersion.findFirstOrThrow({
    where: { promptId },
  });
  const run = await prisma.optimizationRun.create({
    data: {
      ownerId,
      promptId,
      inputVersionId: version.id,
      optimizedBody: "Greet {{name}} warmly, in one line.",
      summary: "Warmer.",
      changes: [],
      model: "claude-opus-5-5",
    },
  });
  runId = run.id;
  // The prompt moves on; the run still starts from version 1.
  await updatePrompt(ownerId, promptId, { body: "Say hello to {{name}}." });
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherId] } } });
  await prisma.$disconnect();
});

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("AI_DAILY_LIMIT", "1000");
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await prisma.aiCall.deleteMany({ where: { userId: ownerId } });
});

const calls = () =>
  prisma.aiCall.findMany({
    where: { userId: ownerId },
    orderBy: { createdAt: "asc" },
  });

describe("testRunText", () => {
  const values = { name: "Ada" };

  it("fills in the current version", async () => {
    expect(
      await testRunText(ownerId, promptId, { source: "current", values }),
    ).toBe("Say hello to Ada.");
  });

  it("fills in either side of an optimization", async () => {
    expect(
      await testRunText(ownerId, promptId, {
        source: "original",
        runId,
        values,
      }),
    ).toBe("Say hi to Ada.");
    expect(
      await testRunText(ownerId, promptId, {
        source: "optimized",
        runId,
        values,
      }),
    ).toBe("Greet Ada warmly, in one line.");
  });

  it("leaves a variable with no value as written", async () => {
    expect(
      await testRunText(ownerId, promptId, { source: "current", values: {} }),
    ).toBe("Say hello to {{name}}.");
  });

  it("only finds the owner's prompts and runs, not in the trash", async () => {
    expect(
      await testRunText(otherId, promptId, { source: "current", values }),
    ).toBeNull();
    expect(
      await testRunText(otherId, promptId, {
        source: "optimized",
        runId,
        values,
      }),
    ).toBeNull();
    expect(
      await testRunText(ownerId, promptId, {
        source: "optimized",
        runId: "missing",
        values,
      }),
    ).toBeNull();

    const trashed = await createPrompt(ownerId, { title: "Old", body: "Old." });
    await deletePrompt(ownerId, trashed.id);
    expect(
      await testRunText(ownerId, trashed.id, { source: "current", values }),
    ).toBeNull();
  });
});

type Ending = Partial<Anthropic.Message> | Error;

/** A stand-in for the SDK client: these pieces of text, then this ending. */
function fakeClaude(pieces: string[], ending: Ending = {}) {
  const stream = vi.fn(() => ({
    async *[Symbol.asyncIterator]() {
      for (const text of pieces) {
        yield {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text },
        };
      }
      if (ending instanceof Error) throw ending;
    },
    finalMessage: () =>
      Promise.resolve({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [],
        stop_reason: "end_turn",
        stop_sequence: null,
        stop_details: null,
        usage: {
          input_tokens: 12,
          output_tokens: 40,
          cache_creation_input_tokens: 3,
          cache_read_input_tokens: 5,
        },
        ...ending,
      }),
  }));
  return {
    client: { messages: { stream } } as unknown as Anthropic,
    model: "claude-opus-5-5",
  } satisfies ClaudeClient;
}

async function collect(events: AsyncIterable<TestRunEvent>) {
  const all: TestRunEvent[] = [];
  for await (const event of events) all.push(event);
  return all;
}

const usageOf = async () =>
  prisma.prompt.findUniqueOrThrow({
    where: { id: promptId },
    select: { usageCount: true, lastUsedAt: true },
  });

describe("runTest", () => {
  it("streams the answer and its token counts, and counts as a use", async () => {
    const before = await usageOf();

    expect(
      await collect(
        runTest(
          ownerId,
          promptId,
          "Say hi.",
          undefined,
          fakeClaude(["Hi", "!"]),
        ),
      ),
    ).toEqual([
      { type: "text", text: "Hi" },
      { type: "text", text: "!" },
      {
        type: "done",
        // Cached prompt tokens count as input too.
        usage: { inputTokens: 20, outputTokens: 40 },
        cutOff: false,
      },
    ]);

    const after = await usageOf();
    expect(after.usageCount).toBe(before.usageCount + 1);
    expect(after.lastUsedAt).not.toBeNull();
    expect(await calls()).toEqual([
      expect.objectContaining({
        feature: "test-run",
        outcome: "ok",
        inputTokens: 12,
        outputTokens: 40,
        cacheWriteTokens: 3,
        cacheReadTokens: 5,
      }),
    ]);
  });

  it("passes on why Claude couldn't answer, without counting a use", async () => {
    const before = await usageOf();

    expect(
      await collect(
        runTest(
          ownerId,
          promptId,
          "Say hi.",
          undefined,
          fakeClaude([], { stop_reason: "refusal" }),
        ),
      ),
    ).toEqual([
      {
        type: "error",
        error: "refused",
        message: "Claude declined this request. Try rewording the prompt.",
      },
    ]);
    expect((await usageOf()).usageCount).toBe(before.usageCount);
  });

  it("counts a run stopped partway as a use", async () => {
    const { APIUserAbortError } = await import("@anthropic-ai/sdk");
    const before = await usageOf();

    expect(
      await collect(
        runTest(
          ownerId,
          promptId,
          "Say hi.",
          undefined,
          fakeClaude(["Hel"], new APIUserAbortError()),
        ),
      ),
    ).toEqual([{ type: "text", text: "Hel" }, { type: "stopped" }]);
    expect((await usageOf()).usageCount).toBe(before.usageCount + 1);
    // The final count never came: about a token for the three characters.
    expect(await calls()).toEqual([
      expect.objectContaining({ outcome: "stopped", outputTokens: 1 }),
    ]);
  });

  it("records a run the browser stopped reading partway", async () => {
    const events = runTest(
      ownerId,
      promptId,
      "Say hi.",
      undefined,
      fakeClaude(["Hello there", ", and more"]),
    );

    expect(await events.next()).toEqual({
      done: false,
      value: { type: "text", text: "Hello there" },
    });
    await events.return(undefined);

    expect(await calls()).toEqual([
      expect.objectContaining({ outcome: "stopped", outputTokens: 3 }),
    ]);
  });

  it("stops at the daily limit without asking Claude", async () => {
    vi.stubEnv("AI_DAILY_LIMIT", "0");
    const claude = fakeClaude(["Hi"]);

    expect(
      await collect(runTest(ownerId, promptId, "Say hi.", undefined, claude)),
    ).toEqual([
      {
        type: "error",
        error: "limited",
        message: "The AI features are turned off on this server.",
      },
    ]);
    expect(
      vi.mocked(claude.client.messages.stream as () => unknown),
    ).not.toHaveBeenCalled();
    expect(await calls()).toHaveLength(0);
  });
});
