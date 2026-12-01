// What the fake Claude (fake-claude.mjs) answers, shared with the tests that
// check for it. No side effects, so tests can import it.

/** The line the fake optimizer adds to the top of every prompt. */
export const ROLE_LINE = "You are a careful, friendly assistant.";

/** The optimizer's JSON answer for a prompt: the prompt with ROLE_LINE added. */
export function optimizerAnswer(prompt) {
  return JSON.stringify({
    optimizedPrompt: `${ROLE_LINE}\n\n${prompt}`,
    summary: "Added a role, so the model knows who it's writing as.",
    changes: [
      {
        description: "Added a role at the top.",
        reason: "A role sets the tone and focus of the answer.",
      },
    ],
  });
}
