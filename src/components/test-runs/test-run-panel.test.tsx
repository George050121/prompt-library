import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TestRunEvent } from "@/lib/test-runs/schemas";

import { TestRunPanel } from "./test-run-panel";

/**
 * A streaming response the test writes to as it goes. Aborting the request
 * ends it the way a real fetch does.
 */
function streamed(signal: AbortSignal | null | undefined) {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  signal?.addEventListener("abort", () =>
    controller.error(new DOMException("Aborted", "AbortError")),
  );
  const encoder = new TextEncoder();
  return {
    response: new Response(body),
    send: (event: TestRunEvent) =>
      controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)),
    end: () => controller.close(),
  };
}

type Stream = ReturnType<typeof streamed>;

let streams: Stream[];
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  streams = [];
  fetchMock = vi.fn((_url: string, init?: RequestInit) => {
    const stream = streamed(init?.signal);
    streams.push(stream);
    return Promise.resolve(stream.response);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const single: ComponentProps<typeof TestRunPanel> = {
  promptId: "p1",
  title: "Greeting",
  targets: [
    { label: "Answer", source: "current", body: "Say hi to {{name}}." },
  ],
  ready: true,
};

async function open(props = single, name = "Test run") {
  const user = userEvent.setup();
  render(<TestRunPanel {...props} />);
  await user.click(screen.getByRole("button", { name }));
  const panel = await screen.findByRole("dialog", { name });
  return { user, panel };
}

/** What was sent in each request. */
const sent = () =>
  fetchMock.mock.calls.map(([url, init]) => ({
    url,
    body: JSON.parse(String((init as RequestInit).body)),
  }));

describe("TestRunPanel", () => {
  it("runs the prompt with your values and shows the answer as it's written", async () => {
    const { user, panel } = await open();

    await user.type(
      within(panel).getByRole("textbox", { name: "name" }),
      "Ada",
    );
    await user.click(within(panel).getByRole("button", { name: "Run" }));

    expect(sent()).toEqual([
      {
        url: "/api/prompts/p1/test-run",
        body: { source: "current", values: { name: "Ada" } },
      },
    ]);
    const output = within(panel).getByRole("region", { name: "Answer" });
    expect(within(output).getByRole("status")).toHaveTextContent(
      "Waiting for Claude…",
    );

    streams[0]!.send({ type: "text", text: "Hi" });
    expect(await within(output).findByText("Hi")).toBeInTheDocument();
    streams[0]!.send({ type: "text", text: " Ada!" });
    expect(await within(output).findByText("Hi Ada!")).toBeInTheDocument();

    streams[0]!.send({
      type: "done",
      usage: { inputTokens: 1200, outputTokens: 40 },
      cutOff: false,
    });
    streams[0]!.end();
    expect(
      await within(output).findByText("1,200 tokens in · 40 out"),
    ).toBeInTheDocument();
    expect(within(output).getByRole("status")).toHaveTextContent("Done");
    expect(
      within(panel).getByRole("button", { name: "Run again" }),
    ).toBeEnabled();
  });

  it("stops the run, keeping what was written", async () => {
    const { user, panel } = await open();
    await user.click(within(panel).getByRole("button", { name: "Run" }));
    streams[0]!.send({ type: "text", text: "Hel" });
    const output = within(panel).getByRole("region", { name: "Answer" });
    await within(output).findByText("Hel");

    await user.click(within(panel).getByRole("button", { name: "Stop" }));

    expect((fetchMock.mock.calls[0]![1] as RequestInit).signal?.aborted).toBe(
      true,
    );
    await waitFor(() =>
      expect(within(output).getByRole("status")).toHaveTextContent("Stopped"),
    );
    expect(within(output).getByText("Hel")).toBeInTheDocument();
  });

  it("compares two versions side by side, with the same values", async () => {
    const { user, panel } = await open(
      {
        ...single,
        targets: [
          {
            label: "Original (version 1)",
            source: "original",
            runId: "r1",
            body: "Say hi to {{name}}.",
          },
          {
            label: "Optimized",
            source: "optimized",
            runId: "r1",
            body: "Greet {{name}} warmly.",
          },
        ],
      },
      "Compare outputs",
    );

    // One field for a variable both versions use.
    await user.type(
      within(panel).getByRole("textbox", { name: "name" }),
      "Ada",
    );
    await user.click(within(panel).getByRole("button", { name: "Run both" }));

    expect(sent().map(({ body }) => body)).toEqual([
      { source: "original", runId: "r1", values: { name: "Ada" } },
      { source: "optimized", runId: "r1", values: { name: "Ada" } },
    ]);
    streams[0]!.send({ type: "text", text: "Hi Ada." });
    streams[1]!.send({ type: "text", text: "Hello, Ada!" });
    expect(
      await within(
        within(panel).getByRole("region", { name: "Original (version 1)" }),
      ).findByText("Hi Ada."),
    ).toBeInTheDocument();
    expect(
      await within(
        within(panel).getByRole("region", { name: "Optimized" }),
      ).findByText("Hello, Ada!"),
    ).toBeInTheDocument();
  });

  it("shows why a run couldn't start", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { message: "The AI features aren't set up yet." },
        {
          status: 503,
        },
      ),
    );
    const { user, panel } = await open();

    await user.click(within(panel).getByRole("button", { name: "Run" }));

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "The AI features aren't set up yet.",
    );
  });

  it("shows Claude's error after the text it wrote", async () => {
    const { user, panel } = await open();
    await user.click(within(panel).getByRole("button", { name: "Run" }));

    streams[0]!.send({ type: "text", text: "Sure" });
    streams[0]!.send({
      type: "error",
      error: "refused",
      message: "Claude declined this.",
    });
    streams[0]!.end();

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "Claude declined this.",
    );
    expect(within(panel).getByText("Sure")).toBeInTheDocument();
    // Trying the same prompt again won't change a refusal.
    expect(
      within(panel).queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("tries again just the answer that failed for a passing reason", async () => {
    const { user, panel } = await open(
      {
        ...single,
        targets: [
          { label: "Original", source: "original", runId: "r1", body: "Hi." },
          {
            label: "Optimized",
            source: "optimized",
            runId: "r1",
            body: "Hello.",
          },
        ],
      },
      "Compare outputs",
    );
    await user.click(within(panel).getByRole("button", { name: "Run both" }));
    streams[0]!.send({ type: "text", text: "Hi there." });
    streams[0]!.send({
      type: "done",
      usage: { inputTokens: 5, outputTokens: 3 },
      cutOff: false,
    });
    streams[0]!.end();
    streams[1]!.send({
      type: "error",
      error: "rate_limited",
      message: "Claude is busy.",
    });
    streams[1]!.end();
    const optimized = within(panel).getByRole("region", { name: "Optimized" });

    await user.click(
      await within(optimized).findByRole("button", { name: "Try again" }),
    );

    expect(sent().map(({ body }) => body.source)).toEqual([
      "original",
      "optimized",
      "optimized",
    ]);
    streams[2]!.send({ type: "text", text: "Hello!" });
    expect(await within(optimized).findByText("Hello!")).toBeInTheDocument();
    // The other answer stays as it was.
    expect(
      within(within(panel).getByRole("region", { name: "Original" })).getByText(
        "Hi there.",
      ),
    ).toBeInTheDocument();
  });

  it("says when the answer was cut off", async () => {
    const { user, panel } = await open();
    await user.click(within(panel).getByRole("button", { name: "Run" }));

    streams[0]!.send({
      type: "done",
      usage: { inputTokens: 10, outputTokens: 64000 },
      cutOff: true,
    });
    streams[0]!.end();

    expect(
      await within(panel).findByText(
        "The answer reached the length limit and was cut off.",
      ),
    ).toBeInTheDocument();
  });

  it("stops the run when the panel closes", async () => {
    const { user, panel } = await open();
    await user.click(within(panel).getByRole("button", { name: "Run" }));

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect((fetchMock.mock.calls[0]![1] as RequestInit).signal?.aborted).toBe(
      true,
    );
  });

  it("is off when the AI features aren't set up", () => {
    render(<TestRunPanel {...single} ready={false} />);
    expect(screen.getByRole("button", { name: "Test run" })).toBeDisabled();
  });
});
