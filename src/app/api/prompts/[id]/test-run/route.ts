import { CLAUDE_ERROR_MESSAGES, isClaudeSetUp } from "@/lib/ai/claude";
import { getCurrentUser } from "@/lib/session";
import { TEST_RUN_TEXT_MAX, testRunInputSchema } from "@/lib/test-runs/schemas";
import { runTest, testRunText } from "@/lib/test-runs/service";

// Runs a prompt against Claude and streams the answer back as it's written,
// one JSON event per line (see TestRunEvent). Closing the request, such as
// with the panel's Stop button, stops Claude too.

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/prompts/[id]/test-run">,
) {
  const user = await getCurrentUser();
  if (!user) {
    // The panel only opens for a signed-in user, so the session has ended.
    return Response.json(
      { message: "You've been signed out. Sign in again to run prompts." },
      { status: 401 },
    );
  }
  const { id } = await ctx.params;

  const parsed = testRunInputSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return Response.json(
      { message: parsed.error.issues[0]?.message ?? "Check what you sent." },
      { status: 400 },
    );
  }
  const text = await testRunText(user.id, id, parsed.data);
  if (text === null) {
    return Response.json(
      { message: "This prompt no longer exists. It may have been deleted." },
      { status: 404 },
    );
  }
  if (!isClaudeSetUp()) {
    return Response.json(
      { message: CLAUDE_ERROR_MESSAGES.not_set_up },
      { status: 503 },
    );
  }
  if (text.length > TEST_RUN_TEXT_MAX) {
    return Response.json(
      {
        message:
          `With these values the prompt comes to ${count(text.length)} characters. ` +
          `A test run can send up to ${count(TEST_RUN_TEXT_MAX)}, so shorten the values and try again.`,
      },
      { status: 413 },
    );
  }

  return new Response(ndjson(runTest(user.id, id, text, request.signal)), {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

/** 100000 as "100,000". */
function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** Sends each event as a line of JSON, as fast as the browser reads them. */
function ndjson(events: AsyncGenerator<object>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async pull(controller) {
      const { value, done } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
    },
    async cancel() {
      await events.return(undefined);
    },
  });
}
