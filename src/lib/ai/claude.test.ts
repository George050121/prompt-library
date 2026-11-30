// @vitest-environment node

import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  askClaude,
  askClaudeFor,
  isClaudeSetUp,
  CLAUDE_ERROR_MESSAGES,
  type ClaudeClient,
  type ClaudeMeter,
  type ClaudeRequest,
  type ClaudeStreamEvent,
  streamClaude,
} from "./claude";
import {
  DEFAULT_CLAUDE_MODEL,
  hasClaudeApiKey,
  MissingApiKeyError,
  readClaudeConfig,
  readDailyLimit,
} from "./config";

// `server-only` throws outside Next.js.
vi.mock("server-only", () => ({}));

type BetaMessage = Anthropic.Beta.BetaMessage;

/** A stand-in for the SDK client: each request ends as the test says. */
function fakeClaude(outcome: BetaMessage | Error) {
  const stream = vi.fn(() => ({
    finalMessage: () =>
      outcome instanceof Error
        ? Promise.reject(outcome)
        : Promise.resolve(outcome),
  }));
  const claude = {
    client: { beta: { messages: { stream } } } as unknown as Anthropic,
    model: "claude-opus-5-5",
  } satisfies ClaudeClient;
  return { claude, stream };
}

/** A response from the API, with the given content and stop reason. */
function reply(overrides: Partial<BetaMessage> = {}): BetaMessage {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [{ type: "text", text: "A clearer prompt.", citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    stop_details: null,
    usage: {
      input_tokens: 120,
      output_tokens: 45,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 80,
      iterations: null,
    },
    ...overrides,
  } as BetaMessage;
}

/** An error as the SDK makes it from an API error response. */
const apiError = (
  status: number,
  type: string,
  message: string,
  details?: object,
) =>
  Anthropic.APIError.generate(
    status,
    { type: "error", error: { type, message, ...(details && { details }) } },
    undefined,
    new Headers({ "request-id": "req_1" }),
  );

const request: ClaudeRequest = {
  feature: "optimize",
  effort: "low",
  maxTokens: 4000,
  system: "You improve prompts.",
  messages: [{ role: "user", content: "Make this prompt clearer: …" }],
};

let info: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  info = vi.spyOn(console, "info").mockImplementation(() => {});
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** The usage line logged for the last answered request. */
const loggedUsage = () =>
  JSON.parse(String(info.mock.lastCall?.[1])) as Record<string, unknown>;

describe("askClaude", () => {
  it("returns Claude's answer and logs what it used", async () => {
    const { claude, stream } = fakeClaude(
      reply({
        content: [
          { type: "thinking", thinking: "", signature: "sig" },
          { type: "text", text: "A clearer ", citations: null },
          { type: "text", text: "prompt.", citations: null },
        ],
      } as Partial<BetaMessage>),
    );

    const result = await askClaude(request, claude);

    expect(result).toEqual({
      ok: true,
      reply: {
        output: "A clearer prompt.",
        model: "claude-opus-5-5",
        usage: {
          inputTokens: 120,
          outputTokens: 45,
          cacheWriteTokens: 0,
          cacheReadTokens: 80,
        },
      },
    });
    // Effort is set, refusals fall back to another model, and nothing the
    // current models reject is sent.
    expect(stream).toHaveBeenCalledWith({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "low" },
      system: "You improve prompts.",
      messages: request.messages,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    expect(loggedUsage()).toEqual({
      feature: "optimize",
      model: "claude-opus-5-5",
      stopReason: "end_turn",
      inputTokens: 120,
      outputTokens: 45,
      cacheWriteTokens: 0,
      cacheReadTokens: 80,
    });
  });

  it("keeps only the answer of the model that took over after a refusal", async () => {
    const { claude } = fakeClaude(
      reply({
        model: "claude-opus-4-8",
        content: [
          { type: "text", text: "Sure, here", citations: null },
          {
            type: "fallback",
            from: { model: "claude-opus-5-5" },
            to: { model: "claude-opus-4-8" },
            trigger: { type: "refusal" },
          },
          { type: "text", text: "Here's the prompt.", citations: null },
        ],
        usage: {
          ...reply().usage,
          iterations: [{ type: "fallback_message" }],
        },
      } as unknown as Partial<BetaMessage>),
    );

    const result = await askClaude(request, claude);

    expect(result).toMatchObject({
      ok: true,
      reply: { output: "Here's the prompt.", model: "claude-opus-4-8" },
    });
    expect(loggedUsage()).toMatchObject({
      model: "claude-opus-4-8",
      fallback: true,
    });
  });

  it("says Claude declined when every model refused", async () => {
    const { claude } = fakeClaude(
      reply({
        content: [],
        stop_reason: "refusal",
        stop_details: { type: "refusal", category: "cyber", explanation: null },
      } as unknown as Partial<BetaMessage>),
    );

    expect(await askClaude(request, claude)).toEqual({
      ok: false,
      error: "refused",
      message: CLAUDE_ERROR_MESSAGES.refused,
    });
    expect(warn).toHaveBeenCalledWith("[claude] optimize: refused (cyber)");
    // A refusal still uses tokens, so it's logged too.
    expect(loggedUsage()).toMatchObject({ stopReason: "refusal" });
  });

  it("says when the answer was cut off or the prompt didn't fit", async () => {
    const cutOff = fakeClaude(reply({ stop_reason: "max_tokens" }));
    expect(await askClaude(request, cutOff.claude)).toMatchObject({
      ok: false,
      error: "cut_off",
    });

    const full = fakeClaude(
      reply({ stop_reason: "model_context_window_exceeded" }),
    );
    expect(await askClaude(request, full.claude)).toMatchObject({
      ok: false,
      error: "too_long",
    });
  });

  it("says to wait when Claude is rate limited", async () => {
    const { claude } = fakeClaude(
      apiError(
        429,
        "rate_limit_error",
        "Number of request tokens has exceeded your per-minute rate limit",
      ),
    );

    expect(await askClaude(request, claude)).toEqual({
      ok: false,
      error: "rate_limited",
      message: CLAUDE_ERROR_MESSAGES.rate_limited,
    });
    expect(warn).toHaveBeenCalledWith(
      "[claude] optimize: rate_limited",
      expect.stringContaining('"requestId":"req_1"'),
    );
    expect(info).not.toHaveBeenCalled();
  });

  it("says Claude is unavailable at a spend limit, when overloaded or offline", async () => {
    const outcomes = [
      apiError(429, "rate_limit_error", "Spend limit reached", {
        error_code: "enforced_spend_limit_reached",
      }),
      apiError(529, "overloaded_error", "Overloaded"),
      apiError(500, "api_error", "Internal server error"),
      new Anthropic.APIConnectionError({ message: "Connection error." }),
      new Anthropic.APIConnectionTimeoutError(),
    ];
    for (const outcome of outcomes) {
      const { claude } = fakeClaude(outcome);
      expect(await askClaude(request, claude)).toMatchObject({
        ok: false,
        error: "unavailable",
        message: CLAUDE_ERROR_MESSAGES.unavailable,
      });
    }
  });

  it("says when the prompt is too long", async () => {
    const outcomes = [
      apiError(
        400,
        "invalid_request_error",
        "prompt is too long: 1200000 tokens > 1000000 maximum",
      ),
      apiError(413, "request_too_large", "Request exceeds the maximum size"),
    ];
    for (const outcome of outcomes) {
      const { claude } = fakeClaude(outcome);
      expect(await askClaude(request, claude)).toMatchObject({
        ok: false,
        error: "too_long",
      });
    }
  });

  it("logs an error for failures the app should fix", async () => {
    const { claude } = fakeClaude(
      apiError(401, "authentication_error", "invalid x-api-key"),
    );

    expect(await askClaude(request, claude)).toEqual({
      ok: false,
      error: "failed",
      message: CLAUDE_ERROR_MESSAGES.failed,
    });
    expect(error).toHaveBeenCalledWith(
      "[claude] optimize: failed",
      expect.stringContaining('"status":401'),
    );
  });

  it("reads a JSON answer from the model that finished it", async () => {
    const format = {
      type: "json_schema" as const,
      schema: { type: "object" },
      parse: (content: string) => JSON.parse(content) as { answer: string },
    };
    const { claude, stream } = fakeClaude(
      reply({
        content: [
          // Cut short when the first model declined: not valid JSON.
          { type: "text", text: '{"answer": "Sure', citations: null },
          {
            type: "fallback",
            from: { model: "claude-opus-5-5" },
            to: { model: "claude-opus-4-8" },
            trigger: { type: "refusal" },
          },
          { type: "text", text: '{"answer": "Here it is."}', citations: null },
        ],
      } as unknown as Partial<BetaMessage>),
    );

    expect(await askClaudeFor(request, format, claude)).toMatchObject({
      ok: true,
      reply: { output: { answer: "Here it is." } },
    });
    // Only the shape goes to the API.
    expect(stream).toHaveBeenCalledWith(
      expect.objectContaining({
        output_config: {
          effort: "low",
          format: { type: "json_schema", schema: { type: "object" } },
        },
      }),
    );
  });

  it("says the AI features aren't set up without an API key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");

    expect(await askClaude(request)).toEqual({
      ok: false,
      error: "not_set_up",
      message: CLAUDE_ERROR_MESSAGES.not_set_up,
    });
    expect(warn).toHaveBeenCalledWith(
      "[claude] optimize: not set up (no ANTHROPIC_API_KEY)",
    );
  });

  it("throws errors that aren't the API's", async () => {
    const { claude } = fakeClaude(new TypeError("a bug"));
    await expect(askClaude(request, claude)).rejects.toThrow("a bug");
  });
});

type StreamOptions = { signal?: AbortSignal };

/**
 * A stand-in for the SDK's plain streaming: these pieces of text as they're
 * written, then this ending.
 */
function fakeStream(pieces: string[], ending: Anthropic.Message | Error) {
  const stream = vi.fn<
    (params: Anthropic.MessageStreamParams, options?: StreamOptions) => object
  >(() => ({
    async *[Symbol.asyncIterator]() {
      for (const text of pieces) {
        yield {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text },
        };
      }
      // Thinking isn't part of the answer.
      yield {
        type: "content_block_delta",
        index: 0,
        delta: { type: "thinking_delta", thinking: "Let me see." },
      };
      if (ending instanceof Error) throw ending;
    },
    finalMessage: () =>
      ending instanceof Error
        ? Promise.reject(ending)
        : Promise.resolve(ending),
  }));
  const claude = {
    client: { messages: { stream } } as unknown as Anthropic,
    model: "claude-opus-5-5",
  } satisfies ClaudeClient;
  return { claude, stream };
}

/** A finished message from the plain API. */
function finished(
  overrides: Partial<Anthropic.Message> = {},
): Anthropic.Message {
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
      input_tokens: 30,
      output_tokens: 200,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    },
    ...overrides,
  } as Anthropic.Message;
}

async function collect(events: AsyncIterable<ClaudeStreamEvent>) {
  const all: ClaudeStreamEvent[] = [];
  for await (const event of events) all.push(event);
  return all;
}

const streamRequest = {
  feature: "test-run",
  effort: "low",
  maxTokens: 64_000,
  prompt: "Say hi to {{name}}.",
} as const;

describe("streamClaude", () => {
  it("streams the answer as it's written, then what it used", async () => {
    const { claude, stream } = fakeStream(["Hello", " there"], finished());
    const signal = new AbortController().signal;

    expect(
      await collect(streamClaude({ ...streamRequest, signal }, claude)),
    ).toEqual([
      { type: "text", text: "Hello" },
      { type: "text", text: " there" },
      {
        type: "done",
        model: "claude-opus-5-5",
        usage: {
          inputTokens: 30,
          outputTokens: 200,
          cacheWriteTokens: 0,
          cacheReadTokens: 0,
        },
        cutOff: false,
      },
    ]);

    const [params, options] = stream.mock.calls[0]!;
    // The prompt alone, with no system prompt of ours.
    expect(params).toEqual({
      model: "claude-opus-5-5",
      max_tokens: 64_000,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "Say hi to {{name}}." }],
    });
    expect(options).toEqual({ signal });
    expect(loggedUsage()).toMatchObject({
      feature: "test-run",
      stopReason: "end_turn",
      outputTokens: 200,
    });
  });

  it("says when the answer was cut off", async () => {
    const { claude } = fakeStream(
      ["A long"],
      finished({ stop_reason: "max_tokens" }),
    );

    expect((await collect(streamClaude(streamRequest, claude))).at(-1)).toEqual(
      expect.objectContaining({ type: "done", cutOff: true }),
    );
  });

  it("says Claude declined, after any text it wrote", async () => {
    const { claude } = fakeStream(
      ["Sure"],
      finished({ stop_reason: "refusal" }),
    );

    expect(await collect(streamClaude(streamRequest, claude))).toEqual([
      { type: "text", text: "Sure" },
      {
        type: "error",
        ok: false,
        error: "refused",
        message: CLAUDE_ERROR_MESSAGES.refused,
      },
    ]);
  });

  it("stops quietly when the signal aborts", async () => {
    const { claude } = fakeStream(["Hel"], new Anthropic.APIUserAbortError());

    expect(await collect(streamClaude(streamRequest, claude))).toEqual([
      { type: "text", text: "Hel" },
      { type: "stopped" },
    ]);
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("says to wait when Claude is rate limited", async () => {
    const { claude } = fakeStream(
      [],
      apiError(429, "rate_limit_error", "Too many requests."),
    );

    expect(await collect(streamClaude(streamRequest, claude))).toEqual([
      {
        type: "error",
        ok: false,
        error: "rate_limited",
        message: CLAUDE_ERROR_MESSAGES.rate_limited,
      },
    ]);
  });

  it("says the AI features aren't set up without an API key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");

    expect(await collect(streamClaude(streamRequest))).toEqual([
      {
        type: "error",
        ok: false,
        error: "not_set_up",
        message: CLAUDE_ERROR_MESSAGES.not_set_up,
      },
    ]);
  });

  it("throws errors that aren't the API's", async () => {
    const { claude } = fakeStream([], new TypeError("a bug"));
    await expect(collect(streamClaude(streamRequest, claude))).rejects.toThrow(
      "a bug",
    );
  });
});

/** A meter that allows calls unless told otherwise, and keeps the records. */
function fakeMeter(limited: string | null = null) {
  const check = vi.fn<ClaudeMeter["check"]>(() => Promise.resolve(limited));
  const record = vi.fn<ClaudeMeter["record"]>(() => Promise.resolve());
  return { meter: { check, record } satisfies ClaudeMeter, check, record };
}

describe("the meter", () => {
  it("records an answered call with what it used", async () => {
    const { claude } = fakeClaude(reply());
    const { meter, record } = fakeMeter();

    await askClaude({ ...request, meter }, claude);

    expect(record).toHaveBeenCalledWith({
      feature: "optimize",
      model: "claude-opus-5-5",
      outcome: "ok",
      usage: {
        inputTokens: 120,
        outputTokens: 45,
        cacheWriteTokens: 0,
        cacheReadTokens: 80,
      },
    });
  });

  it("records a failed call, with no tokens", async () => {
    const { claude } = fakeClaude(
      apiError(529, "overloaded_error", "Overloaded."),
    );
    const { meter, record } = fakeMeter();

    await askClaude({ ...request, meter }, claude);

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "unavailable",
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          cacheWriteTokens: 0,
          cacheReadTokens: 0,
        },
      }),
    );
  });

  it("doesn't call Claude over the limit", async () => {
    const { claude, stream } = fakeClaude(reply());
    const { meter, record } = fakeMeter("Over the limit.");

    expect(await askClaude({ ...request, meter }, claude)).toEqual({
      ok: false,
      error: "limited",
      message: "Over the limit.",
    });
    expect(stream).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("keeps the answer when the record can't be saved", async () => {
    const { claude } = fakeClaude(reply());
    const { meter, record } = fakeMeter();
    record.mockRejectedValue(new Error("database down"));

    expect(await askClaude({ ...request, meter }, claude)).toMatchObject({
      ok: true,
    });
    expect(error).toHaveBeenCalledWith(
      "[claude] optimize: couldn't record the call",
      "database down",
    );
  });

  it("records a streamed answer, and one stopped partway", async () => {
    const finishedRun = fakeStream(["Hi"], finished());
    const first = fakeMeter();
    await collect(
      streamClaude(
        { ...streamRequest, meter: first.meter },
        finishedRun.claude,
      ),
    );
    expect(first.record).toHaveBeenCalledWith(
      expect.objectContaining({ feature: "test-run", outcome: "ok" }),
    );

    const stoppedRun = fakeStream(
      ["Hello there, friend"],
      new Anthropic.APIUserAbortError(),
    );
    const second = fakeMeter();
    await collect(
      streamClaude(
        { ...streamRequest, meter: second.meter },
        stoppedRun.claude,
      ),
    );
    // No final count came, so the output is estimated from the text.
    expect(second.record).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "stopped",
        usage: expect.objectContaining({ outputTokens: 5 }),
      }),
    );
  });

  it("doesn't stream over the limit", async () => {
    const { claude, stream } = fakeStream(["Hi"], finished());
    const { meter } = fakeMeter("Over the limit.");

    expect(
      await collect(streamClaude({ ...streamRequest, meter }, claude)),
    ).toEqual([
      {
        type: "error",
        ok: false,
        error: "limited",
        message: "Over the limit.",
      },
    ]);
    expect(stream).not.toHaveBeenCalled();
  });
});

describe("readDailyLimit", () => {
  it("reads a whole number, and is 50 otherwise", () => {
    expect(readDailyLimit({ AI_DAILY_LIMIT: " 20 " })).toBe(20);
    expect(readDailyLimit({ AI_DAILY_LIMIT: "0" })).toBe(0);
    for (const value of [undefined, "", "-1", "2.5", "lots"]) {
      expect(readDailyLimit({ AI_DAILY_LIMIT: value })).toBe(50);
    }
  });
});

describe("isClaudeSetUp", () => {
  it("is true only with an API key", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(isClaudeSetUp()).toBe(true);
    vi.stubEnv("ANTHROPIC_API_KEY", " ");
    expect(isClaudeSetUp()).toBe(false);
    expect(hasClaudeApiKey({})).toBe(false);
  });
});

describe("readClaudeConfig", () => {
  it("needs an API key, and says where to set it", () => {
    for (const key of [undefined, "", "   "]) {
      expect(() => readClaudeConfig({ ANTHROPIC_API_KEY: key })).toThrow(
        MissingApiKeyError,
      );
    }
    expect(() => readClaudeConfig({})).toThrow(
      /ANTHROPIC_API_KEY is not set.*\.env\.local/,
    );
  });

  it("uses Claude Opus 5.5 unless another model is named", () => {
    expect(readClaudeConfig({ ANTHROPIC_API_KEY: "test-key" })).toEqual({
      apiKey: "test-key",
      model: DEFAULT_CLAUDE_MODEL,
    });
    expect(DEFAULT_CLAUDE_MODEL).toBe("claude-opus-5-5");
    expect(
      readClaudeConfig({
        ANTHROPIC_API_KEY: " test-key ",
        ANTHROPIC_MODEL: " claude-sonnet-5-5 ",
      }),
    ).toEqual({ apiKey: "test-key", model: "claude-sonnet-5-5" });
    expect(
      readClaudeConfig({ ANTHROPIC_API_KEY: "test-key", ANTHROPIC_MODEL: "" })
        .model,
    ).toBe(DEFAULT_CLAUDE_MODEL);
  });
});
