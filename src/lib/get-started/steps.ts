// The Get started guide's steps (PRO-56), kept apart from the service so the
// guide's components can use them without the database.

/** The guide's steps, in order. */
export const GET_STARTED_STEPS = [
  "add",
  "use",
  "improve",
  "version",
  "share",
] as const;

export type GetStartedStep = (typeof GET_STARTED_STEPS)[number];

export type GetStartedState = {
  /** Whether the user hid the guide. */
  hidden: boolean;
  /** Which steps they've done. */
  done: Record<GetStartedStep, boolean>;
  /**
   * One of their own prompts to try the steps on: the most recently updated,
   * preferring one with {{fields}} to fill in. Null if they have none.
   */
  tryPrompt: { id: string; title: string } | null;
};
