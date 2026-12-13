import { Circle, CircleCheck, PartyPopper } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";

import { buttonVariants } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { shorten } from "@/lib/format";
import {
  GET_STARTED_STEPS,
  type GetStartedState,
  type GetStartedStep,
} from "@/lib/get-started/steps";

import { HideGuideButton } from "./hide-guide-button";
import { NewWorkspaceButton } from "./new-workspace-button";

const STEP_TEXT: Record<
  GetStartedStep,
  { title: string; description: React.ReactNode }
> = {
  add: {
    title: "Add some prompts",
    description:
      "Start with the ready-made starter prompts, take popular ones from Discover, or write or import your own.",
  },
  use: {
    title: "Fill in and copy a prompt",
    description: (
      <>
        Words in{" "}
        <code className="font-mono text-[0.85em]">{"{{double braces}}"}</code>{" "}
        are fields. Choose Copy… on a prompt, fill them in, then paste the
        result into Claude or any AI chat.
      </>
    ),
  },
  improve: {
    title: "Improve a prompt with Claude",
    description:
      "Optimize suggests a better version and explains each change. Test run shows what the prompt produces.",
  },
  version: {
    title: "Edit and keep every version",
    description:
      "Every save keeps the version before it. Compare any two, or restore one, from History.",
  },
  share: {
    title: "Share with your team",
    description:
      "Make a workspace, invite people with a link, then move prompts in. Your workspaces are listed in the sidebar.",
  },
};

/**
 * The Get started guide on All prompts (PRO-56): what to try, with each step
 * ticked once it's done. The Claude step is left out when Claude isn't set up.
 */
export function GetStartedCard({
  done,
  tryPrompt,
  claudeReady,
}: Pick<GetStartedState, "done" | "tryPrompt"> & {
  /** Whether the AI features can call Claude. */
  claudeReady: boolean;
}) {
  const steps = GET_STARTED_STEPS.filter(
    (step) => claudeReady || step !== "improve",
  );
  const doneCount = steps.filter((step) => done[step]).length;
  const allDone = doneCount === steps.length;

  function action(step: GetStartedStep) {
    const placement = "shrink-0 self-start";
    const className = cn(
      buttonVariants({ variant: "outline", size: "sm" }),
      placement,
    );
    if (step === "share") return <NewWorkspaceButton className={placement} />;
    if (step === "add") {
      return (
        <Link href="/discover" className={className}>
          Browse Discover
        </Link>
      );
    }
    if (!tryPrompt) return null;
    const title = shorten(tryPrompt.title, 32);
    if (step === "use" || step === "improve") {
      return (
        <Link href={`/prompts/${tryPrompt.id}`} className={className}>
          Open “{title}”
        </Link>
      );
    }
    if (step === "version") {
      return (
        <Link href={`/prompts/${tryPrompt.id}/edit`} className={className}>
          Edit “{title}”
        </Link>
      );
    }
    return null;
  }

  return (
    <section
      aria-labelledby="get-started-title"
      className="rounded-xl border bg-card p-4 text-card-foreground sm:p-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          {allDone ? (
            <PartyPopper
              className="mt-0.5 size-5 shrink-0 text-primary"
              aria-hidden
            />
          ) : null}
          <div>
            <h2 id="get-started-title" className="text-base font-medium">
              {allDone ? "You’re all set" : "Get started"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {allDone
                ? "You’ve tried everything in this guide."
                : `${doneCount} of ${steps.length} done`}
            </p>
          </div>
        </div>
        <HideGuideButton />
      </div>

      {/* One segment a step; "2 of 5 done" above says the same in words. */}
      <div className="mt-3 flex gap-1" aria-hidden>
        {steps.map((step) => (
          <div
            key={step}
            className={cn(
              "h-1.5 flex-1 rounded-full",
              done[step] ? "bg-primary" : "bg-muted",
            )}
          />
        ))}
      </div>

      {allDone ? null : (
        <ol className="mt-2 divide-y">
          {steps.map((step) => {
            const { title, description } = STEP_TEXT[step];
            const isDone = done[step];
            const Icon = isDone ? CircleCheck : Circle;
            return (
              <li key={step} className="flex gap-3 py-3 last:pb-0">
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    isDone ? "text-primary" : "text-muted-foreground/60",
                  )}
                  aria-hidden
                />
                <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <h3
                      className={cn(
                        "text-sm font-medium",
                        isDone && "text-muted-foreground",
                      )}
                    >
                      {title}
                      {isDone ? <span className="sr-only"> (done)</span> : null}
                    </h3>
                    {isDone ? null : (
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {description}
                      </p>
                    )}
                  </div>
                  {isDone ? null : action(step)}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        Tip: press <Kbd>?</Kbd> for the keyboard shortcuts, such as the command
        palette that finds any prompt.
      </p>
    </section>
  );
}
