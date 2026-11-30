import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import {
  hasClaudeApiKey,
  MissingApiKeyError,
  readClaudeConfig,
} from "./config";

// The one way the app calls Claude. Server-only: the API key never reaches the
// browser, and importing this from a client component fails the build.
//
// Every AI feature goes through askClaude (for text), askClaudeFor (for an
// answer in a JSON shape) or streamClaude (for text shown as it's written),
// which handle errors, refusals and the usage log in one place and return
// either Claude's answer or a message the UI can show as it is.

type BetaMessage = Anthropic.Beta.BetaMessage;
type AnyMessage = BetaMessage | Anthropic.Message;

export type ClaudeClient = { client: Anthropic; model: string };

let shared: ClaudeClient | undefined;

/**
 * The shared client and the model to use, made on first use. Throws
 * MissingApiKeyError without ANTHROPIC_API_KEY. The SDK retries rate limits
 * and server errors twice on its own before giving up.
 */
export function getClaude(): ClaudeClient {
  if (!shared) {
    const { apiKey, model } = readClaudeConfig();
    shared = { client: new Anthropic({ apiKey }), model };
  }
  return shared;
}

/**
 * Whether the AI features can run: false without an API key. For server
 * components deciding whether to offer an AI button.
 */
export function isClaudeSetUp(): boolean {
  return hasClaudeApiKey();
}

/** How hard Claude thinks before answering. Set it for each feature. */
export type ClaudeEffort = NonNullable<
  Anthropic.Beta.BetaOutputConfig["effort"]
>;

export type ClaudeRequest = {
  /** Which feature is asking, such as "optimize", for the usage log. */
  feature: string;
  /**
   * "low" or "medium" for quick jobs, "high" for hard ones. Claude Opus 5.5
   * always thinks, and effort is how to make that quicker or deeper; it
   * defaults to "medium", so each feature says what it needs.
   */
  effort: ClaudeEffort;
  /** The most Claude may write, thinking included. */
  maxTokens: number;
  system?: string;
  /**
   * Cache the system prompt, for one that's the same on every call: repeat
   * calls within a few minutes read it from the cache at a tenth of the
   * price. It must be at least 512 tokens long to be cached.
   */
  cacheSystem?: boolean;
  /**
   * The conversation, ending with the user's turn: current models don't take
   * a prefilled assistant turn.
   */
  messages: Anthropic.Beta.BetaMessageParam[];
};

/** Tokens a request used, for cost tracking. */
export type ClaudeUsage = {
  inputTokens: number;
  outputTokens: number;
  /** Prompt tokens written to the cache. */
  cacheWriteTokens: number;
  /** Prompt tokens read from the cache. */
  cacheReadTokens: number;
};

/**
 * The JSON shape of a structured answer and how to read it: for example
 * betaZodOutputFormat(schema) from "@anthropic-ai/sdk/helpers/beta/zod".
 */
export type ClaudeOutputFormat<T> = Anthropic.Beta.BetaJSONOutputFormat & {
  parse(content: string): T;
};

export type ClaudeReply<T = string> = {
  /** The answer: its text, or with askClaudeFor, the parsed JSON. */
  output: T;
  /** The model that answered: a fallback model, if it took over. */
  model: string;
  usage: ClaudeUsage;
};

/** What the UI says when asking Claude didn't work. */
export const CLAUDE_ERROR_MESSAGES = {
  rate_limited:
    "Claude is getting too many requests right now. Wait a minute and try again.",
  unavailable: "Claude isn't available right now. Try again in a few minutes.",
  refused: "Claude declined this request. Try rewording the prompt.",
  too_long: "This prompt is too long for Claude. Shorten it and try again.",
  cut_off:
    "Claude's answer was too long and got cut off. Try again with a shorter prompt.",
  failed: "Something went wrong while asking Claude. Try again later.",
  not_set_up:
    "The AI features aren't set up yet: the server needs an Anthropic API key.",
} as const;

export type ClaudeErrorKind = keyof typeof CLAUDE_ERROR_MESSAGES;

export type ClaudeFailure = {
  ok: false;
  error: ClaudeErrorKind;
  message: string;
};

export type ClaudeResult<T = string> =
  { ok: true; reply: ClaudeReply<T> } | ClaudeFailure;

const failure = (error: ClaudeErrorKind): ClaudeFailure => ({
  ok: false,
  error,
  message: CLAUDE_ERROR_MESSAGES[error],
});

// On a refusal, the API runs the request again on the model Anthropic
// recommends for that kind of refusal, in the same call.
const REFUSAL_FALLBACK = "server-side-fallback-2026-07-01";

/**
 * Asks Claude and returns its answer, or which way it failed with a message
 * for the UI. The usage of every answered request is logged, refused ones too.
 * Errors that aren't the API's (bugs) are thrown.
 */
export async function askClaude(
  request: ClaudeRequest,
  claude?: ClaudeClient,
): Promise<ClaudeResult> {
  const sent = await send(request, undefined, claude);
  if (!sent.ok) return sent;
  return { ok: true, reply: replyOf(sent.message, answerText(sent.message)) };
}

/**
 * Like askClaude, for an answer in a JSON shape. The API holds Claude to the
 * shape, so the answer always fits it unless it was cut off or refused; those
 * come back as failures, and so does anything that still doesn't parse.
 */
export async function askClaudeFor<T>(
  request: ClaudeRequest,
  format: ClaudeOutputFormat<T>,
  claude?: ClaudeClient,
): Promise<ClaudeResult<T>> {
  const sent = await send(request, format, claude);
  if (!sent.ok) return sent;
  let output: T;
  try {
    // Parsed here rather than by the SDK, which would also try the text of a
    // model that declined before a fallback model took over.
    output = format.parse(answerText(sent.message));
  } catch (error) {
    console.error(
      `[claude] ${request.feature}: the answer doesn't fit its JSON shape`,
      error instanceof Error ? error.message : error,
    );
    return failure("failed");
  }
  return { ok: true, reply: replyOf(sent.message, output) };
}

/**
 * Sends a request and returns Claude's finished message, or why there isn't
 * one. Without an API key, that's "not set up". Streams under the hood, which
 * keeps a long answer clear of request timeouts, and waits for the whole
 * message.
 */
async function send(
  request: ClaudeRequest,
  format: Anthropic.Beta.BetaJSONOutputFormat | undefined,
  claude: ClaudeClient | undefined,
): Promise<{ ok: true; message: BetaMessage } | ClaudeFailure> {
  const setUp = claude ?? claudeIfSetUp(request.feature);
  if (!setUp) return failure("not_set_up");
  const { client, model } = setUp;
  let message: BetaMessage;
  try {
    message = await client.beta.messages
      .stream({
        model,
        max_tokens: request.maxTokens,
        output_config: {
          effort: request.effort,
          // Only the shape: the parse function stays here (see askClaudeFor).
          ...(format && {
            format: { type: format.type, schema: format.schema },
          }),
        },
        ...(request.system !== undefined && {
          system: request.cacheSystem
            ? [
                {
                  type: "text" as const,
                  text: request.system,
                  cache_control: { type: "ephemeral" as const },
                },
              ]
            : request.system,
        }),
        messages: request.messages,
        betas: [REFUSAL_FALLBACK],
        fallbacks: "default",
      })
      .finalMessage();
  } catch (error) {
    const kind = errorKind(error);
    if (!kind) throw error;
    logError(request.feature, model, kind, error);
    return failure(kind);
  }

  logUsage(request.feature, message);
  // Check why Claude stopped before reading what it wrote.
  switch (message.stop_reason) {
    case "end_turn":
    case "stop_sequence":
      return { ok: true, message };
    case "refusal":
      // Every model in the fallback chain declined. The category is only
      // informational, and can be missing.
      console.warn(
        `[claude] ${request.feature}: refused (${message.stop_details?.category ?? "no category"})`,
      );
      return failure("refused");
    case "max_tokens":
      return failure("cut_off");
    case "model_context_window_exceeded":
      return failure("too_long");
    default:
      // Tool use and pauses: no feature asks for tools yet.
      console.error(
        `[claude] ${request.feature}: unexpected stop reason ${message.stop_reason}`,
      );
      return failure("failed");
  }
}

export type ClaudeStreamRequest = Pick<
  ClaudeRequest,
  "feature" | "effort" | "maxTokens"
> & {
  /** The user's turn, sent as it is, with no system prompt. */
  prompt: string;
  /** Aborting it stops Claude, and with it the billing for the rest. */
  signal?: AbortSignal;
};

/** What streamClaude yields: text as it's written, then how it ended. */
export type ClaudeStreamEvent =
  | { type: "text"; text: string }
  | {
      type: "done";
      model: string;
      usage: ClaudeUsage;
      /** True if the answer hit maxTokens and stopped partway. */
      cutOff: boolean;
    }
  /** Stopped through the signal. */
  | { type: "stopped" }
  | ({ type: "error" } & ClaudeFailure);

/**
 * Streams Claude's answer to a prompt: each piece of text as it arrives, then
 * one last event saying how it ended. A refusal or an error can come after
 * some text. Without an API key, the only event is a "not set up" error.
 * Errors that aren't the API's (bugs) are thrown.
 *
 * This uses the plain streaming API, without the refusal fallback askClaude
 * has: a fallback model would start its answer over, after text from the
 * model that declined is already on screen.
 */
export async function* streamClaude(
  request: ClaudeStreamRequest,
  claude?: ClaudeClient,
): AsyncGenerator<ClaudeStreamEvent, void, undefined> {
  const setUp = claude ?? claudeIfSetUp(request.feature);
  if (!setUp) {
    yield { type: "error", ...failure("not_set_up") };
    return;
  }
  const { client, model } = setUp;
  let message: Anthropic.Message;
  try {
    const stream = client.messages.stream(
      {
        model,
        max_tokens: request.maxTokens,
        output_config: { effort: request.effort },
        messages: [{ role: "user", content: request.prompt }],
      },
      { signal: request.signal },
    );
    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        yield { type: "text", text: event.delta.text };
      }
    }
    message = await stream.finalMessage();
  } catch (error) {
    if (error instanceof Anthropic.APIUserAbortError) {
      console.info(`[claude] ${request.feature}: stopped`);
      yield { type: "stopped" };
      return;
    }
    const kind = errorKind(error);
    if (!kind) throw error;
    logError(request.feature, model, kind, error);
    yield { type: "error", ...failure(kind) };
    return;
  }

  logUsage(request.feature, message);
  switch (message.stop_reason) {
    case "end_turn":
    case "stop_sequence":
    case "max_tokens":
      yield {
        type: "done",
        model: message.model,
        usage: usageOf(message),
        cutOff: message.stop_reason === "max_tokens",
      };
      return;
    case "refusal":
      console.warn(
        `[claude] ${request.feature}: refused (${message.stop_details?.category ?? "no category"})`,
      );
      yield { type: "error", ...failure("refused") };
      return;
    case "model_context_window_exceeded":
      yield { type: "error", ...failure("too_long") };
      return;
    default:
      console.error(
        `[claude] ${request.feature}: unexpected stop reason ${message.stop_reason}`,
      );
      yield { type: "error", ...failure("failed") };
  }
}

function replyOf<T>(message: BetaMessage, output: T): ClaudeReply<T> {
  return { output, model: message.model, usage: usageOf(message) };
}

/** The shared client, or undefined without an API key. */
function claudeIfSetUp(feature: string): ClaudeClient | undefined {
  try {
    return getClaude();
  } catch (error) {
    if (!(error instanceof MissingApiKeyError)) throw error;
    console.warn(`[claude] ${feature}: not set up (no ANTHROPIC_API_KEY)`);
    return undefined;
  }
}

/**
 * Which way a request failed, or undefined for errors that aren't the API's.
 * From the most specific error class to the least.
 */
function errorKind(error: unknown): ClaudeErrorKind | undefined {
  if (error instanceof Anthropic.RateLimitError) {
    // A spend limit stays until the account changes; waiting won't help.
    return error.errorCode?.endsWith("_spend_limit_reached")
      ? "unavailable"
      : "rate_limited";
  }
  if (error instanceof Anthropic.ContentTooLargeError) return "too_long";
  if (
    error instanceof Anthropic.BadRequestError &&
    // A prompt over the model's context window has no error code of its own,
    // so its message is the only sign. If the wording changes, the UI just
    // shows the general message instead.
    /prompt is too long/i.test(error.apiMessage ?? "")
  ) {
    return "too_long";
  }
  // 500s, 503s and 529 (overloaded).
  if (error instanceof Anthropic.InternalServerError) return "unavailable";
  // No response at all: the network, or a timeout.
  if (error instanceof Anthropic.APIConnectionError) return "unavailable";
  // Anything else from the API (a bad request, a rejected key, a model the
  // account can't use) is the app's to fix, not the user's.
  if (error instanceof Anthropic.APIError) return "failed";
  return undefined;
}

/** The answer's text, from the model that finished it. */
function answerText(message: BetaMessage): string {
  // Anything before the last fallback block came from a model that declined.
  const start =
    message.content.findLastIndex((block) => block.type === "fallback") + 1;
  return message.content
    .slice(start)
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
}

function usageOf({ usage }: AnyMessage): ClaudeUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
  };
}

/** One line per answered request, for tracking what the AI features cost. */
function logUsage(feature: string, message: AnyMessage) {
  const fallback =
    "iterations" in message.usage &&
    (message.usage.iterations ?? []).some(
      (entry) => entry.type === "fallback_message",
    );
  console.info(
    "[claude] usage",
    JSON.stringify({
      feature,
      model: message.model,
      ...(fallback && { fallback }),
      stopReason: message.stop_reason,
      ...usageOf(message),
    }),
  );
}

function logError(
  feature: string,
  model: string,
  kind: ClaudeErrorKind,
  error: unknown,
) {
  const details =
    error instanceof Anthropic.APIError
      ? {
          status: error.status,
          type: error.type,
          code: error.errorCode,
          requestId: error.requestID,
          message: error.apiMessage ?? error.message,
        }
      : {};
  // Failures the app should fix are errors; the rest are passing conditions.
  const log = kind === "failed" ? console.error : console.warn;
  log(`[claude] ${feature}: ${kind}`, JSON.stringify({ model, ...details }));
}
