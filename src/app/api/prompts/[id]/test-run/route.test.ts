// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest";

import { isClaudeSetUp } from "@/lib/ai/claude";
import { getCurrentUser } from "@/lib/session";
import { TEST_RUN_TEXT_MAX, type TestRunEvent } from "@/lib/test-runs/schemas";
import { runTest, testRunText } from "@/lib/test-runs/service";

import { POST } from "./route";

vi.mock("@/lib/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/ai/claude", () => ({
  isClaudeSetUp: vi.fn(),
  CLAUDE_ERROR_MESSAGES: { not_set_up: "Not set up." },
}));
vi.mock("@/lib/test-runs/service", () => ({
  testRunText: vi.fn(),
  runTest: vi.fn(),
}));

const user = vi.mocked(getCurrentUser);
const setUp = vi.mocked(isClaudeSetUp);
const text = vi.mocked(testRunText);
const run = vi.mocked(runTest);

beforeEach(() => {
  vi.clearAllMocks();
  user.mockResolvedValue({ id: "u1" } as Awaited<
    ReturnType<typeof getCurrentUser>
  >);
  setUp.mockReturnValue(true);
  text.mockResolvedValue("Say hi to Ada.");
});

function post(body: unknown) {
  const request = new Request("http://localhost/api/prompts/p1/test-run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return {
    request,
    response: POST(request, { params: Promise.resolve({ id: "p1" }) }),
  };
}

describe("POST /api/prompts/[id]/test-run", () => {
  it("streams the run's events, one JSON object per line", async () => {
    let finished = false;
    run.mockImplementation(async function* () {
      try {
        yield { type: "text", text: "Hi" } satisfies TestRunEvent;
        yield {
          type: "done",
          usage: { inputTokens: 5, outputTokens: 2 },
          cutOff: false,
        } satisfies TestRunEvent;
      } finally {
        finished = true;
      }
    });
    const { request, response } = post({
      source: "optimized",
      runId: "r1",
      values: { name: "Ada" },
    });

    const res = await response;

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe(
      "application/x-ndjson; charset=utf-8",
    );
    expect(await res.text()).toBe(
      '{"type":"text","text":"Hi"}\n{"type":"done","usage":{"inputTokens":5,"outputTokens":2},"cutOff":false}\n',
    );
    expect(finished).toBe(true);
    expect(text).toHaveBeenCalledWith("u1", "p1", {
      source: "optimized",
      runId: "r1",
      values: { name: "Ada" },
    });
    // Closing the request stops Claude.
    expect(run).toHaveBeenCalledWith(
      "u1",
      "p1",
      "Say hi to Ada.",
      request.signal,
    );
  });

  it("stops the run when the browser stops reading", async () => {
    let finished = false;
    run.mockImplementation(async function* () {
      try {
        yield { type: "text", text: "Hi" } satisfies TestRunEvent;
        yield { type: "text", text: " there" } satisfies TestRunEvent;
      } finally {
        finished = true;
      }
    });

    const res = await post({}).response;
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();

    expect(finished).toBe(true);
  });

  it("needs a signed-in user", async () => {
    user.mockResolvedValue(null);
    const res = await post({}).response;
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      message: "You've been signed out. Sign in again to run prompts.",
    });
    expect(text).not.toHaveBeenCalled();
  });

  it("turns down input it can't use", async () => {
    const res = await post({ source: "optimized" }).response;
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      message: "Say which optimization to run.",
    });
  });

  it("says when the prompt is gone", async () => {
    text.mockResolvedValue(null);
    const res = await post({}).response;
    expect(res.status).toBe(404);
    expect(run).not.toHaveBeenCalled();
  });

  it("says when the AI features aren't set up", async () => {
    setUp.mockReturnValue(false);
    const res = await post({}).response;
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ message: "Not set up." });
    expect(run).not.toHaveBeenCalled();
  });

  it("turns down a filled-in prompt that's too long to send", async () => {
    text.mockResolvedValue("x".repeat(TEST_RUN_TEXT_MAX + 1));
    const res = await post({}).response;
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      message:
        "With these values the prompt comes to 100,001 characters. A test run " +
        "can send up to 100,000, so shorten the values and try again.",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("sends a filled-in prompt right at the limit", async () => {
    text.mockResolvedValue("x".repeat(TEST_RUN_TEXT_MAX));
    run.mockImplementation(async function* () {});
    const res = await post({}).response;
    expect(res.status).toBe(200);
    expect(run).toHaveBeenCalled();
  });
});
