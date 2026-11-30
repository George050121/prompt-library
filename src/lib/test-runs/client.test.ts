import { describe, expect, it } from "vitest";

import { readTestRunEvents } from "./client";
import type { TestRunEvent } from "./schemas";

/** A response body that arrives in these chunks. */
function body(...chunks: string[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect(events: AsyncIterable<TestRunEvent>) {
  const all: TestRunEvent[] = [];
  for await (const event of events) all.push(event);
  return all;
}

describe("readTestRunEvents", () => {
  it("reads one event per line, even when a line arrives in pieces", async () => {
    expect(
      await collect(
        readTestRunEvents(
          body(
            '{"type":"text","text":"Hel',
            'lo"}\n{"type":"text","text":" ✨"}\n',
            '{"type":"done","usage":{"inputTokens":1,"outputTokens":2},"cutOff":false}',
          ),
        ),
      ),
    ).toEqual([
      { type: "text", text: "Hello" },
      { type: "text", text: " ✨" },
      {
        type: "done",
        usage: { inputTokens: 1, outputTokens: 2 },
        cutOff: false,
      },
    ]);
  });

  it("keeps a character split across chunks whole", async () => {
    const bytes = new TextEncoder().encode('{"type":"text","text":"é"}\n');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // "é" is two bytes; send them in separate chunks.
        const split = bytes.indexOf(0xc3) + 1;
        controller.enqueue(bytes.slice(0, split));
        controller.enqueue(bytes.slice(split));
        controller.close();
      },
    });

    expect(await collect(readTestRunEvents(stream))).toEqual([
      { type: "text", text: "é" },
    ]);
  });
});
