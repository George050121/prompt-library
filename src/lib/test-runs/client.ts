import type { TestRunEvent } from "./schemas";

/**
 * Reads the events a test run streams back, one JSON object per line, as
 * they arrive. Lines may be split across chunks.
 */
export async function* readTestRunEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<TestRunEvent, void, undefined> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffered += decoder.decode(value, { stream: true });
      const lines = buffered.split("\n");
      buffered = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim()) yield JSON.parse(line) as TestRunEvent;
      }
    }
    buffered += decoder.decode();
    if (buffered.trim()) yield JSON.parse(buffered) as TestRunEvent;
  } finally {
    reader.releaseLock();
  }
}
