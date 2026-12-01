// A stand-in for the Claude API in end-to-end tests, so they never call the
// real one (which costs money and answers differently each time). The app
// under test points its Anthropic SDK here with ANTHROPIC_BASE_URL.
//
// It answers the optimizer's request the way Claude would, streamed: the same
// prompt with a role added at the top, so the prompt's {{variables}} are kept.
// Plain Node, no dependencies: Playwright starts it as a second web server.
import { createServer } from "node:http";

import { optimizerAnswer } from "./fake-claude-answer.mjs";

const port = Number(process.env.FAKE_CLAUDE_PORT ?? 3199);

/** The prompt the optimizer was asked to improve, from the request's user turn. */
function promptIn(request) {
  const turn = request.messages?.at(-1)?.content ?? "";
  const text =
    typeof turn === "string"
      ? turn
      : turn.map((block) => block.text ?? "").join("");
  return text.match(/<prompt>\n([\s\S]*?)\n<\/prompt>/)?.[1] ?? "";
}

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.end("ok");
    return;
  }
  if (req.method !== "POST" || !req.url?.startsWith("/v1/messages")) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        type: "error",
        error: { type: "not_found_error", message: "Not faked" },
      }),
    );
    return;
  }

  let body = "";
  for await (const chunk of req) body += chunk;
  const request = JSON.parse(body);
  const answer = optimizerAnswer(promptIn(request));

  // The events of a streamed Messages API response, in order.
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    "request-id": "req_fake",
  });
  const send = (event, data) =>
    res.write(
      `event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`,
    );
  send("message_start", {
    message: {
      id: "msg_fake",
      type: "message",
      role: "assistant",
      model: request.model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: {
        input_tokens: 1200,
        output_tokens: 1,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
      },
    },
  });
  send("content_block_start", {
    index: 0,
    content_block: { type: "text", text: "" },
  });
  send("content_block_delta", {
    index: 0,
    delta: { type: "text_delta", text: answer },
  });
  send("content_block_stop", { index: 0 });
  send("message_delta", {
    delta: { stop_reason: "end_turn", stop_sequence: null },
    usage: { output_tokens: 240 },
  });
  send("message_stop", {});
  res.end();
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Fake Claude API on http://127.0.0.1:${port}`);
});
