import type { ActionFailure } from "@/lib/prompts/actions";

export const OFFLINE = "Check your connection and try again.";

/**
 * What to say when a workspace action fails: the rule it broke, such as
 * "Only admins can do that.", or that the workspace is gone.
 */
export function actionMessage(failure: ActionFailure, task: string): string {
  if (failure.error === "not_found") {
    return "This workspace no longer exists, or you’re no longer in it.";
  }
  return Object.values(failure.fieldErrors).flat()[0] ?? `Couldn't ${task}.`;
}
