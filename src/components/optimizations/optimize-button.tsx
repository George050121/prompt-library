"use client";

import { LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { canRetry } from "@/lib/ai/errors";
import { optimizePromptAction } from "@/lib/optimizations/actions";
import { optimizationHref } from "@/lib/optimizations/paths";
import {
  OPTIMIZE_GOALS,
  OPTIMIZE_MAX_LENGTH,
  optimizeInputSchema,
  tooLongToOptimize,
} from "@/lib/optimizations/schemas";
import { cn } from "@/lib/utils";

type Goal = (typeof OPTIMIZE_GOALS)[number];
type Choice = "none" | Goal | "custom";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "none", label: "No particular goal" },
  { value: "shorter", label: "Shorter" },
  { value: "more detailed", label: "More detailed" },
  { value: "more structured", label: "More structured" },
  { value: "for code generation", label: "For code generation" },
  { value: "custom", label: "Something else" },
];

/** The goal picker's starting choice for a goal used before. */
function choiceFor(goal: string | null | undefined): [Choice, string] {
  if (!goal) return ["none", ""];
  const preset = OPTIMIZE_GOALS.find((value) => value === goal);
  return preset ? [preset, ""] : ["custom", goal];
}

// After this long, the progress message says it's taking a while.
const SLOW_AFTER_SECONDS = 45;

type Phase =
  /** `retry` when trying the same thing again could work. */
  | { name: "choosing"; error?: string; retry?: boolean }
  | { name: "working"; startedAt: number }
  | { name: "opening" };

/**
 * Optimizes the prompt's saved version: asks for an optional goal, waits for
 * Claude with a way to cancel, then opens the review screen. Cancelling stops
 * the waiting, not Claude: a run that finishes anyway is still saved, for
 * the optimization history.
 *
 * On the review screen it's "Try again": it starts from the same goal, and
 * the suggestion it `replaces` is discarded once the new one is ready.
 */
export function OptimizeButton({
  promptId,
  bodyLength,
  ready,
  disabled = false,
  describedBy,
  size,
  goal,
  replaces,
}: {
  promptId: string;
  /** The saved text's length, to turn down a prompt that's too long upfront. */
  bodyLength: number;
  /** Whether the AI features are set up. If not, the button is off. */
  ready: boolean;
  disabled?: boolean;
  /** IDs of text that explains why the button is off. */
  describedBy?: string;
  size?: "sm";
  /** The goal to start from, such as the one used last time. */
  goal?: string | null;
  /** The pending run this one tries again. */
  replaces?: string;
}) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  // A new dialog each time the page is hidden, so one that closed while the
  // page was hidden doesn't play its closing animation when it's shown again.
  const [dialogKey, setDialogKey] = useState(0);
  const [phase, setPhase] = useState<Phase>({ name: "choosing" });
  const [choice, setChoice] = useState<Choice>(() => choiceFor(goal)[0]);
  const [custom, setCustom] = useState(() => choiceFor(goal)[1]);
  const [customError, setCustomError] = useState<string | null>(null);
  const [, startNavigation] = useTransition();
  // Each request gets a number; cancelling moves on to the next one, so a
  // late answer to a cancelled request is ignored.
  const request = useRef(0);

  const tooLong = bodyLength > OPTIMIZE_MAX_LENGTH;
  const Icon = replaces ? RefreshCw : Sparkles;
  const working = phase.name === "working" || phase.name === "opening";

  // When the page is hidden (another page opened, or Back pressed while
  // waiting), forget the request and close, so coming back starts fresh.
  useLayoutEffect(() => {
    // The latest request is the one to forget, so this reads the ref late on
    // purpose.
    const requests = request;
    return () => {
      requests.current++;
      setOpen(false);
      setPhase({ name: "choosing" });
      setDialogKey((key) => key + 1);
    };
  }, []);

  function cancel() {
    request.current++;
    setPhase({ name: "choosing" });
  }

  async function optimize() {
    if (working || tooLong) return;
    if (choice === "custom" && !custom.trim()) {
      setCustomError("Describe your goal, or pick one of the others.");
      return;
    }
    const parsed = optimizeInputSchema.safeParse({
      goal:
        choice === "none" ? undefined : choice === "custom" ? custom : choice,
      replaces,
    });
    if (!parsed.success) {
      setCustomError(parsed.error.issues[0]?.message ?? "Check the goal.");
      return;
    }

    const current = ++request.current;
    setCustomError(null);
    setPhase({ name: "working", startedAt: Date.now() });
    let result;
    try {
      result = await optimizePromptAction(promptId, parsed.data);
    } catch {
      result = null;
    }
    if (current !== request.current) return;

    if (result?.ok) {
      const href = optimizationHref(promptId, result.data.id);
      setPhase({ name: "opening" });
      // The dialog stays up until the review screen is ready.
      startNavigation(() => {
        setOpen(false);
        router.push(href);
      });
      return;
    }
    setPhase({
      name: "choosing",
      error: !result
        ? "Couldn't reach the server. Check your connection and try again."
        : result.error === "invalid"
          ? (result.fieldErrors.goal?.[0] ?? "Check the goal and try again.")
          : result.error === "not_found"
            ? "This prompt no longer exists. It may have been deleted."
            : result.message,
      retry:
        !result ||
        (result.error !== "invalid" &&
          result.error !== "not_found" &&
          canRetry(result.error)),
    });
  }

  return (
    <>
      <Button
        variant="outline"
        size={size}
        disabled={!ready || disabled}
        aria-haspopup="dialog"
        aria-describedby={describedBy}
        onClick={() => setOpen(true)}
      >
        <Icon data-icon="inline-start" aria-hidden />
        {replaces ? "Try again" : "Optimize"}
      </Button>
      <Dialog
        key={dialogKey}
        open={open}
        disablePointerDismissal={working}
        onOpenChange={(next) => {
          if (phase.name === "opening") return;
          if (!next && phase.name === "working") cancel();
          setOpen(next);
          if (!next) setPhase({ name: "choosing" });
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {replaces ? "Try again" : "Optimize this prompt"}
            </DialogTitle>
            <DialogDescription>
              {replaces
                ? "Claude makes a new suggestion from the prompt as it is now. This one is discarded once the new one is ready."
                : "Claude suggests an improved version. You'll see each change, and why, before anything changes in your prompt."}
            </DialogDescription>
          </DialogHeader>

          {working ? (
            <Progress
              startedAt={phase.name === "working" ? phase.startedAt : null}
            />
          ) : tooLong ? (
            <p role="alert" className="text-sm text-destructive">
              {tooLongToOptimize(bodyLength)}
            </p>
          ) : (
            <form
              id={`${id}-form`}
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                // The dialog renders elsewhere in the page but React still
                // passes its events up through the button's parents, which
                // can include the prompt editor's own form.
                event.stopPropagation();
                void optimize();
              }}
              className="flex flex-col gap-3"
            >
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 font-medium">
                  Goal{" "}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {CHOICES.map(({ value, label }) => (
                    <label
                      key={value}
                      className={cn(
                        "inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-sm transition-colors select-none hover:bg-muted",
                        "has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground",
                        "has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50",
                      )}
                    >
                      <input
                        type="radio"
                        name={`${id}-goal`}
                        value={value}
                        checked={choice === value}
                        onChange={() => {
                          setChoice(value);
                          setCustomError(null);
                        }}
                        className="sr-only"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {choice === "custom" ? (
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`${id}-custom`} className="sr-only">
                      Your goal
                    </label>
                    <Input
                      id={`${id}-custom`}
                      value={custom}
                      onChange={(event) => {
                        setCustom(event.target.value);
                        setCustomError(null);
                      }}
                      placeholder="A friendlier tone, for customer support"
                      autoComplete="off"
                      autoFocus
                      aria-invalid={!!customError}
                      aria-describedby={
                        customError ? `${id}-custom-error` : undefined
                      }
                    />
                    {customError ? (
                      <p
                        id={`${id}-custom-error`}
                        className="text-sm text-destructive"
                      >
                        {customError}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </fieldset>
              {phase.name === "choosing" && phase.error ? (
                <p role="alert" className="text-sm text-destructive">
                  {phase.error}
                </p>
              ) : null}
            </form>
          )}

          <DialogFooter>
            {working ? (
              <Button
                variant="outline"
                onClick={cancel}
                disabled={phase.name === "opening"}
              >
                Cancel
              </Button>
            ) : (
              <>
                <DialogClose render={<Button variant="outline" />}>
                  Close
                </DialogClose>
                {tooLong ? null : (
                  <Button type="submit" form={`${id}-form`}>
                    <Icon data-icon="inline-start" aria-hidden />
                    {replaces || (phase.name === "choosing" && phase.retry)
                      ? "Try again"
                      : "Optimize"}
                  </Button>
                )}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * What's happening while Claude works, with how long it's been. Only the
 * message is announced to screen readers, not every tick of the timer.
 */
function Progress({ startedAt }: { startedAt: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  const seconds =
    startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
  const slow = seconds >= SLOW_AFTER_SECONDS;

  return (
    <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3">
      <LoaderCircle
        aria-hidden
        className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground"
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p role="status" className="font-medium">
          {startedAt === null
            ? "Opening the result…"
            : slow
              ? "Still working. Long prompts can take a couple of minutes."
              : "Claude is improving your prompt…"}
        </p>
        {startedAt === null ? null : (
          <p className="text-muted-foreground tabular-nums">
            {seconds === 1 ? "1 second" : `${seconds} seconds`}
            {slow ? "" : " · Usually under a minute"}
          </p>
        )}
      </div>
    </div>
  );
}
