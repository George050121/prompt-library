// Runs the optimizer fixtures (src/lib/ai/optimizer/fixtures.ts) through
// Claude and writes a report to review by hand, before and after changing the
// optimizer's instructions:
//
//   npm run optimizer:fixtures
//   npm run optimizer:fixtures -- --only spanish,goal-shorter
//
// Each fixture is one real request to the Claude API, so a run costs money:
// about a dollar for all of them with Claude Opus 5.5. It needs
// ANTHROPIC_API_KEY in .env.local. Reports go to optimizer-runs/ (git-ignored).

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { config } from "dotenv";

import { type ClaudeUsage, getClaude } from "@/lib/ai/claude";
import {
  type OptimizerFixture,
  OPTIMIZER_FIXTURES,
} from "@/lib/ai/optimizer/fixtures";
import {
  optimizePrompt,
  type OptimizerResult,
  placeholderChanges,
} from "@/lib/ai/optimizer/optimize";
import { OPTIMIZER_PROMPT_VERSION } from "@/lib/ai/optimizer/system-prompt";

// A few at a time: quicker than one by one, and clear of rate limits.
const CONCURRENCY = 3;

type Outcome = {
  fixture: OptimizerFixture;
  seconds: number;
} & (
  | {
      ok: true;
      result: OptimizerResult;
      model: string;
      usage: ClaudeUsage;
      missing: string[];
      added: string[];
    }
  | { ok: false; error: string }
);

async function main() {
  config({ path: [".env.local", ".env"], quiet: true });
  const { values } = parseArgs({ options: { only: { type: "string" } } });
  const only = values.only?.split(",").map((id) => id.trim());
  const unknown = only?.filter(
    (id) => !OPTIMIZER_FIXTURES.some((fixture) => fixture.id === id),
  );
  if (unknown?.length) {
    throw new Error(`No fixture named ${unknown.join(", ")}.`);
  }
  const fixtures = only
    ? OPTIMIZER_FIXTURES.filter((fixture) => only.includes(fixture.id))
    : OPTIMIZER_FIXTURES;

  // Fails here, with a clear message, when there's no API key.
  const { model } = getClaude();
  console.log(
    `Optimizing ${fixtures.length} fixtures with ${model} (instructions v${OPTIMIZER_PROMPT_VERSION})…`,
  );

  const outcomes = await mapWithLimit(fixtures, CONCURRENCY, run);
  const report = formatReport(outcomes, model);
  const dir = path.join(process.cwd(), "optimizer-runs");
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
  const file = path.join(dir, `v${OPTIMIZER_PROMPT_VERSION}-${stamp}.md`);
  await writeFile(file, report);

  const failed = outcomes.filter((outcome) => !outcome.ok).length;
  const lost = outcomes.filter(
    (outcome) => outcome.ok && outcome.missing.length > 0,
  ).length;
  console.log(`\nReport: ${path.relative(process.cwd(), file)}`);
  if (failed || lost) {
    console.log(
      `${failed} failed, ${lost} lost variables. See the report for details.`,
    );
    process.exitCode = 1;
  }
}

async function run(fixture: OptimizerFixture): Promise<Outcome> {
  const started = performance.now();
  const answer = await optimizePrompt(fixture);
  const seconds = (performance.now() - started) / 1000;
  if (!answer.ok) {
    console.log(`✗ ${fixture.id}: ${answer.error}`);
    return { fixture, seconds, ok: false, error: answer.message };
  }
  const result = answer.reply.output;
  const { missing, added } = placeholderChanges(
    fixture.body,
    result.optimizedPrompt,
  );
  const warning = missing.length ? ` (lost ${missing.join(" ")})` : "";
  console.log(`✓ ${fixture.id} in ${seconds.toFixed(1)}s${warning}`);
  return {
    fixture,
    seconds,
    ok: true,
    result,
    model: answer.reply.model,
    usage: answer.reply.usage,
    missing,
    added,
  };
}

/** Runs `task` on each item, at most `limit` at once, keeping their order. */
async function mapWithLimit<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

function formatReport(outcomes: Outcome[], model: string): string {
  const answered = outcomes.filter((outcome) => outcome.ok);
  const total = (key: keyof ClaudeUsage) =>
    answered.reduce((sum, outcome) => sum + outcome.usage[key], 0);
  const lines = [
    `# Optimizer fixtures: instructions v${OPTIMIZER_PROMPT_VERSION}`,
    "",
    `Run on ${new Date().toISOString()} with ${model}.`,
    `${answered.length} of ${outcomes.length} answered. Tokens: ${total("inputTokens").toLocaleString("en")} in, ${total("outputTokens").toLocaleString("en")} out (thinking included).`,
    "",
    "For each fixture, check the optimized prompt against what a good result looks like.",
  ];
  outcomes.forEach((outcome, index) => {
    const { fixture } = outcome;
    lines.push(
      "",
      `## ${index + 1}. ${fixture.id}: ${fixture.title ?? "Untitled"}`,
      "",
      `**Goal:** ${fixture.goal ?? "none"}`,
      "",
      `**What a good result looks like:** ${fixture.notes}`,
      "",
      "### Original",
      "",
      fenced(fixture.body),
    );
    if (!outcome.ok) {
      lines.push("", `**Failed:** ${outcome.error}`);
      return;
    }
    const { result, usage, missing, added } = outcome;
    const variables = [
      missing.length ? `⚠️ lost ${missing.map(code).join(", ")}` : "all kept",
      ...(added.length ? [`added ${added.map(code).join(", ")}`] : []),
    ].join("; ");
    lines.push(
      "",
      "### Optimized",
      "",
      result.optimizedPrompt === fixture.body
        ? "_Unchanged._"
        : fenced(result.optimizedPrompt),
      "",
      `**Summary:** ${result.summary}`,
      "",
      "**Changes:**",
      "",
      ...(result.changes.length
        ? result.changes.map(
            (change) => `- ${change.description} _(${change.reason})_`,
          )
        : ["- None"]),
      "",
      `**Variables:** ${variables}`,
      "",
      `**Model, tokens and time:** ${outcome.model}; ${usage.inputTokens.toLocaleString("en")} in, ${usage.outputTokens.toLocaleString("en")} out; ${outcome.seconds.toFixed(1)}s`,
    );
  });
  return `${lines.join("\n")}\n`;
}

/** Text in a fenced block, with a fence longer than any backticks inside. */
function fenced(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}text\n${text}\n${fence}`;
}

const code = (text: string) => `\`${text}\``;

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
