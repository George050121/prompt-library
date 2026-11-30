"use client";

import {
  Columns2,
  FlaskConical,
  LoaderCircle,
  Play,
  RotateCw,
  Square,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { VariableFields } from "@/components/prompts/variable-fields";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  findVariables,
  type TemplateVariable,
  type VariableValues,
} from "@/lib/prompts/variables";
import { canRetry } from "@/lib/ai/errors";
import { readTestRunEvents } from "@/lib/test-runs/client";
import type { TestRunSource } from "@/lib/test-runs/schemas";
import { cn } from "@/lib/utils";

/** One text to run, such as the prompt, or one side of an optimization. */
export type TestRunTarget = {
  /** What the output is labeled with, such as "Optimized". */
  label: string;
  source: TestRunSource;
  /** The optimization run, for "original" and "optimized". */
  runId?: string;
  /** The text, for finding its variables. The server runs its own copy. */
  body: string;
};

type Run = {
  status: "idle" | "waiting" | "streaming" | "done" | "stopped" | "failed";
  text: string;
  usage?: { inputTokens: number; outputTokens: number };
  cutOff?: boolean;
  error?: string;
  /** Whether trying this run again could work. */
  retry?: boolean;
};

const idle: Run = { status: "idle", text: "" };

/** Every variable in the texts, once each, with the first default found. */
function variablesOf(targets: TestRunTarget[]): TemplateVariable[] {
  const byName = new Map<string, TemplateVariable>();
  for (const target of targets) {
    for (const variable of findVariables(target.body)) {
      if (!byName.has(variable.name)) byName.set(variable.name, variable);
    }
  }
  return [...byName.values()];
}

/**
 * Runs a prompt against Claude and shows the answer as it's written, with a
 * Stop button that stops Claude too. With two targets it compares them: both
 * run at once with the same values, side by side. The prompt is sent as it
 * is, with no instructions added, so the run shows how it behaves on its own.
 */
export function TestRunPanel({
  promptId,
  title,
  targets,
  ready,
  describedBy,
}: {
  promptId: string;
  /** The prompt's title, for the description. */
  title: string;
  targets: TestRunTarget[];
  /** Whether the AI features are set up. If not, the button is off. */
  ready: boolean;
  /** IDs of text that explains why the button is off. */
  describedBy?: string;
}) {
  const compare = targets.length > 1;
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<VariableValues>({});
  const [runs, setRuns] = useState<Run[]>(() => targets.map(() => idle));
  const controller = useRef<AbortController | null>(null);
  const variables = useMemo(() => variablesOf(targets), [targets]);
  const running = runs.some(
    (run) => run.status === "waiting" || run.status === "streaming",
  );
  const ran = runs.some((run) => run.status !== "idle");

  // Leaving the page (or Back) stops a run, so Claude isn't left writing an
  // answer nobody sees.
  useLayoutEffect(() => {
    const current = controller;
    return () => {
      current.current?.abort();
      current.current = null;
    };
  }, []);

  function update(index: number, change: (run: Run) => Run) {
    setRuns((all) => all.map((run, i) => (i === index ? change(run) : run)));
  }

  function stop() {
    controller.current?.abort();
    controller.current = null;
  }

  async function start() {
    stop();
    const abort = new AbortController();
    controller.current = abort;
    setRuns(targets.map(() => ({ status: "waiting", text: "" })));
    await Promise.all(
      targets.map((target, index) => runOne(target, index, abort.signal)),
    );
    if (controller.current === abort) controller.current = null;
  }

  /** Runs one target again, leaving the others as they are. */
  function retry(index: number) {
    const target = targets[index];
    if (!target) return;
    const abort = controller.current ?? new AbortController();
    controller.current = abort;
    update(index, () => ({ status: "waiting", text: "" }));
    void runOne(target, index, abort.signal);
  }

  async function runOne(
    target: TestRunTarget,
    index: number,
    signal: AbortSignal,
  ) {
    try {
      const response = await fetch(`/api/prompts/${promptId}/test-run`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: target.source,
          runId: target.runId,
          values,
        }),
        signal,
      });
      if (!response.ok || !response.body) {
        const body: unknown = await response.json().catch(() => null);
        const message =
          body && typeof body === "object" && "message" in body
            ? String(body.message)
            : "Couldn't run the prompt. Try again.";
        update(index, (run) => ({
          ...run,
          status: "failed",
          error: message,
          // Signed out, gone or not set up: trying again won't change that.
          retry: response.status >= 500 && response.status !== 503,
        }));
        return;
      }
      for await (const event of readTestRunEvents(response.body)) {
        if (event.type === "text") {
          update(index, (run) => ({
            ...run,
            status: "streaming",
            text: run.text + event.text,
          }));
        } else if (event.type === "done") {
          update(index, (run) => ({
            ...run,
            status: "done",
            usage: event.usage,
            cutOff: event.cutOff,
          }));
        } else if (event.type === "stopped") {
          update(index, (run) => ({ ...run, status: "stopped" }));
        } else {
          update(index, (run) => ({
            ...run,
            status: "failed",
            error: event.message,
            retry: canRetry(event.error),
          }));
        }
      }
      // The stream ended without saying how: the server stopped partway.
      update(index, (run) =>
        run.status === "waiting" || run.status === "streaming"
          ? {
              ...run,
              status: "failed",
              error: "The answer stopped unexpectedly. Try again.",
              retry: true,
            }
          : run,
      );
    } catch {
      update(index, (run) =>
        signal.aborted
          ? { ...run, status: "stopped" }
          : {
              ...run,
              status: "failed",
              error:
                "Couldn't reach the server. Check your connection and try again.",
              retry: true,
            },
      );
    }
  }

  const Icon = compare ? Columns2 : FlaskConical;
  const name = compare ? "Compare outputs" : "Test run";

  return (
    <>
      <Button
        variant="outline"
        disabled={!ready}
        aria-haspopup="dialog"
        aria-describedby={describedBy}
        onClick={() => setOpen(true)}
      >
        <Icon data-icon="inline-start" aria-hidden />
        {name}
      </Button>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          // Closing the panel stops a run; what's been written stays.
          if (!next) stop();
          setOpen(next);
        }}
      >
        <SheetContent
          className={cn(
            "w-full gap-0",
            compare
              ? "data-[side=right]:sm:max-w-5xl"
              : "data-[side=right]:sm:max-w-xl",
          )}
        >
          <SheetHeader className="border-b pr-12">
            <SheetTitle>{name}</SheetTitle>
            <SheetDescription className="break-words">
              {compare
                ? `Runs both versions of “${title}” with the same values, side by side.`
                : `Sends “${title}” to Claude as it is, with no instructions added.`}{" "}
              Each run is a real request to Claude.
            </SheetDescription>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
            <div className="flex flex-col gap-4">
              {variables.length > 0 ? (
                <VariableFields
                  variables={variables}
                  values={values}
                  onValuesChange={setValues}
                />
              ) : null}
              <div className="flex gap-2">
                {/*
                  Separate keys, so Stop and Run are never the same button:
                  stopping swaps them, and a click on a reused button could
                  land on Run as it appears.
                */}
                {running ? (
                  <Button key="stop" variant="outline" onClick={stop}>
                    <Square data-icon="inline-start" aria-hidden />
                    Stop
                  </Button>
                ) : (
                  <Button key="run" onClick={() => void start()}>
                    <Play data-icon="inline-start" aria-hidden />
                    {ran ? "Run again" : compare ? "Run both" : "Run"}
                  </Button>
                )}
              </div>
            </div>

            <div
              className={cn(
                "grid gap-4",
                compare && "md:grid-cols-2 md:items-start",
              )}
            >
              {targets.map((target, index) => (
                <Output
                  key={`${target.source}-${target.runId ?? ""}`}
                  label={target.label}
                  run={runs[index] ?? idle}
                  onRetry={() => retry(index)}
                />
              ))}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

const statusLabels: Record<Run["status"], string> = {
  idle: "",
  waiting: "Waiting for Claude…",
  streaming: "Writing…",
  done: "Done",
  stopped: "Stopped",
  failed: "Didn't finish",
};

/**
 * One answer: its text as it arrives, how it ended, and the tokens used. A
 * run that failed in a way trying again could fix offers to.
 */
function Output({
  label,
  run,
  onRetry,
}: {
  label: string;
  run: Run;
  onRetry: () => void;
}) {
  const busy = run.status === "waiting" || run.status === "streaming";
  return (
    <section
      aria-label={label}
      aria-busy={busy || undefined}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border"
    >
      <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2 text-sm">
        <h3 className="font-medium">{label}</h3>
        {/* Only how it's going is announced, not every word. */}
        <p
          role="status"
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          {busy ? (
            <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
          ) : null}
          {statusLabels[run.status]}
        </p>
      </div>
      <div className="min-h-32 p-3 text-sm leading-relaxed break-words whitespace-pre-wrap">
        {run.text ||
          (run.status === "idle" ? (
            <span className="text-muted-foreground">
              Claude&apos;s answer appears here.
            </span>
          ) : null)}
      </div>
      {run.status === "failed" && run.error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2">
          <p role="alert" className="text-sm text-destructive">
            {run.error}
          </p>
          {run.retry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RotateCw data-icon="inline-start" aria-hidden />
              Try again
            </Button>
          ) : null}
        </div>
      ) : null}
      {run.cutOff ? (
        <p className="border-t px-3 py-2 text-sm text-muted-foreground">
          The answer reached the length limit and was cut off.
        </p>
      ) : null}
      {run.usage ? (
        <p className="border-t px-3 py-2 text-xs text-muted-foreground tabular-nums">
          {run.usage.inputTokens.toLocaleString("en")} tokens in ·{" "}
          {run.usage.outputTokens.toLocaleString("en")} out
        </p>
      ) : null}
    </section>
  );
}
