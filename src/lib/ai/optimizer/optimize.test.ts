// @vitest-environment node

import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ClaudeClient } from "@/lib/ai/claude";

import { OPTIMIZER_FIXTURES } from "./fixtures";
import {
  optimizePrompt,
  optimizerMessage,
  type OptimizerResult,
  placeholderChanges,
} from "./optimize";
import { OPTIMIZER_SYSTEM_PROMPT } from "./system-prompt";

// `server-only` throws outside Next.js.
vi.mock("server-only", () => ({}));

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

type StreamParams = Record<string, unknown> & {
  output_config: { effort: string; format: object };
};

/** A stand-in for the SDK client that answers with this text. */
function fakeClaude(text: string) {
  // Takes the request's params, like the SDK's stream().
  const stream = vi.fn<
    (params: StreamParams) => { finalMessage: () => Promise<unknown> }
  >(() => ({
    finalMessage: () =>
      Promise.resolve({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text, citations: null }],
        stop_reason: "end_turn",
        stop_sequence: null,
        stop_details: null,
        usage: {
          input_tokens: 1500,
          output_tokens: 600,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          iterations: null,
        },
      }),
  }));
  const claude = {
    client: { beta: { messages: { stream } } } as unknown as Anthropic,
    model: "claude-opus-5-5",
  } satisfies ClaudeClient;
  return { claude, stream };
}

const result: OptimizerResult = {
  optimizedPrompt:
    "Translate the text below into French, keeping its formatting.\n\n{{text}}",
  summary: "Tightened the wording; the prompt was already clear.",
  changes: [
    { description: "Merged two sentences", reason: "Says the same in less." },
  ],
};

describe("optimizePrompt", () => {
  it("sends the prompt with the optimizer's instructions and reads the answer", async () => {
    const { claude, stream } = fakeClaude(JSON.stringify(result));

    const answer = await optimizePrompt(
      { body: "Translate this to French: {{text}}", goal: "shorter" },
      claude,
    );

    expect(answer).toMatchObject({ ok: true, reply: { output: result } });
    const params = stream.mock.lastCall![0];
    expect(params).toMatchObject({
      // Cached: the instructions are the same on every call.
      system: [
        {
          type: "text",
          text: OPTIMIZER_SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      max_tokens: 16_000,
      output_config: { effort: "medium" },
      messages: [
        {
          role: "user",
          content: expect.stringContaining(
            "<prompt>\nTranslate this to French: {{text}}\n</prompt>",
          ),
        },
      ],
    });
    // The answer's JSON shape, and nothing the API wouldn't take.
    expect(params.output_config.format).toMatchObject({
      type: "json_schema",
      schema: {
        type: "object",
        required: ["optimizedPrompt", "summary", "changes"],
      },
    });
    expect(params.output_config.format).not.toHaveProperty("parse");
    expect(console.info).toHaveBeenCalledWith(
      "[claude] usage",
      expect.stringContaining('"feature":"optimize@v1"'),
    );
  });

  it("says the AI features aren't set up without an API key", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("ANTHROPIC_API_KEY", "");

    expect(await optimizePrompt({ body: "Say hi." })).toMatchObject({
      ok: false,
      error: "not_set_up",
    });
  });

  it("fails clearly when the answer doesn't fit the shape", async () => {
    const { claude } = fakeClaude(JSON.stringify({ optimizedPrompt: "Hi" }));

    expect(await optimizePrompt({ body: "Say hi." }, claude)).toMatchObject({
      ok: false,
      error: "failed",
    });
    expect(console.error).toHaveBeenCalledWith(
      "[claude] optimize@v1: the answer doesn't fit its JSON shape",
      expect.any(String),
    );
  });
});

describe("optimizerMessage", () => {
  it("puts the prompt in tags, with its title, description and goal", () => {
    expect(
      optimizerMessage({
        title: "Follow-up email",
        description: "After a client call.",
        body: "Write a follow-up to {{name}}.",
        goal: "shorter",
      }),
    ).toBe(
      [
        "<title>Follow-up email</title>",
        "<description>After a client call.</description>",
        "<prompt>\nWrite a follow-up to {{name}}.\n</prompt>",
        "<goal>shorter</goal>",
        "Improve this prompt toward the goal.",
      ].join("\n\n"),
    );
  });

  it("on a second try, names the text the first one lost", () => {
    expect(
      optimizerMessage({
        body: "Email {{name}} about {{topic}}.",
        keep: ["{{name}}", "{{topic}}"],
      }),
    ).toBe(
      [
        "<prompt>\nEmail {{name}} about {{topic}}.\n</prompt>",
        "Keep each of these exactly as written: {{name}}, {{topic}}",
        "Improve this prompt.",
      ].join("\n\n"),
    );
  });

  it("leaves out what isn't given", () => {
    expect(optimizerMessage({ body: "Say hi.", description: null })).toBe(
      "<prompt>\nSay hi.\n</prompt>\n\nImprove this prompt.",
    );
  });
});

describe("placeholderChanges", () => {
  it("finds variables lost or changed, by their exact text", () => {
    expect(
      placeholderChanges(
        "Email {{name}} about {{topic}} in a {{tone: friendly}} tone.",
        "Email {{name}} in a {{tone:friendly}} tone.",
      ),
    ).toEqual({
      missing: ["{{topic}}", "{{tone: friendly}}"],
      added: ["{{tone:friendly}}"],
    });
  });

  it("finds variables added, and keeps other template syntax too", () => {
    expect(
      placeholderChanges(
        "Hi {{user.name}}: {{#each items}}{{this}}{{/each}}",
        "Hi {{user.name}}, here are your items: {{#each items}}{{this}}{{/each}}. Delivery: {{delivery_date}}",
      ),
    ).toEqual({ missing: [], added: ["{{delivery_date}}"] });
  });

  it("doesn't mind a variable moved or used again", () => {
    expect(
      placeholderChanges(
        "Summarize {{text}} for {{audience}}.",
        "Audience: {{audience}}\n\nText: {{text}}\n\nWrite for {{audience}}.",
      ),
    ).toEqual({ missing: [], added: [] });
  });
});

describe("the fixtures", () => {
  it("are 10 to 15 prompts, each with a unique name and notes", () => {
    expect(OPTIMIZER_FIXTURES.length).toBeGreaterThanOrEqual(10);
    expect(OPTIMIZER_FIXTURES.length).toBeLessThanOrEqual(15);
    const ids = OPTIMIZER_FIXTURES.map((fixture) => fixture.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const fixture of OPTIMIZER_FIXTURES) {
      expect(fixture.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(fixture.body.trim()).not.toBe("");
      expect(fixture.notes.length).toBeGreaterThan(40);
    }
  });

  it("cover prompts with variables, goals and none", () => {
    const withVariables = OPTIMIZER_FIXTURES.filter((fixture) =>
      /\{\{/.test(fixture.body),
    );
    const withGoals = OPTIMIZER_FIXTURES.filter((fixture) => fixture.goal);
    expect(withVariables.length).toBeGreaterThanOrEqual(5);
    expect(withGoals.length).toBeGreaterThanOrEqual(3);
    expect(withGoals.length).toBeLessThan(OPTIMIZER_FIXTURES.length);
  });
});
