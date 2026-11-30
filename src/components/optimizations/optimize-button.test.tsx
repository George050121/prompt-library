import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { optimizePromptAction } from "@/lib/optimizations/actions";

import { OptimizeButton } from "./optimize-button";

vi.mock("@/lib/optimizations/actions", () => ({
  optimizePromptAction: vi.fn(),
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const optimizeAction = vi.mocked(optimizePromptAction);

type Result = Awaited<ReturnType<typeof optimizePromptAction>>;

// The button only reads the run's ID.
const success = (id = "run1") => ({ ok: true, data: { id } }) as Result;

/** A result the test hands back when it chooses, like a slow Claude. */
function later() {
  let resolve!: (result: Result) => void;
  const promise = new Promise<Result>((done) => (resolve = done));
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

function setup(
  props: Partial<ComponentProps<typeof OptimizeButton>> = {},
  user = userEvent.setup(),
) {
  render(<OptimizeButton promptId="p1" bodyLength={120} ready {...props} />);
  return { user };
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Optimize" }));
  return screen.findByRole("dialog", { name: "Optimize this prompt" });
}

const submit = (dialog: HTMLElement) =>
  within(dialog).getByRole("button", { name: "Optimize" });

describe("OptimizeButton", () => {
  it("optimizes toward the goal you pick, then opens the review", async () => {
    optimizeAction.mockResolvedValue(success());
    const { user } = setup();
    const dialog = await openDialog(user);

    expect(
      within(dialog).getByRole("radio", { name: "No particular goal" }),
    ).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: "Shorter" }));
    await user.click(submit(dialog));

    expect(optimizeAction).toHaveBeenCalledWith("p1", { goal: "shorter" });
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/prompts/p1/optimizations/run1"),
    );
  });

  it("sends no goal unless you pick one", async () => {
    optimizeAction.mockResolvedValue(success());
    const { user } = setup();
    const dialog = await openDialog(user);

    await user.click(submit(dialog));

    expect(optimizeAction).toHaveBeenCalledWith("p1", { goal: undefined });
  });

  it("takes a goal of your own, trimmed", async () => {
    optimizeAction.mockResolvedValue(success());
    const { user } = setup();
    const dialog = await openDialog(user);

    await user.click(
      within(dialog).getByRole("radio", { name: "Something else" }),
    );
    await user.click(submit(dialog));
    const custom = within(dialog).getByRole("textbox", { name: "Your goal" });
    expect(custom).toHaveAccessibleDescription(
      "Describe your goal, or pick one of the others.",
    );
    expect(optimizeAction).not.toHaveBeenCalled();

    await user.type(custom, "  friendlier{Enter}");

    expect(optimizeAction).toHaveBeenCalledWith("p1", { goal: "friendlier" });
  });

  it("turns down a goal that's too long", async () => {
    const { user } = setup();
    const dialog = await openDialog(user);

    await user.click(
      within(dialog).getByRole("radio", { name: "Something else" }),
    );
    const custom = within(dialog).getByRole("textbox", { name: "Your goal" });
    await user.click(custom);
    await user.paste("x".repeat(301));
    await user.click(submit(dialog));

    expect(custom).toHaveAccessibleDescription(
      "Keep the goal under 300 characters.",
    );
    expect(optimizeAction).not.toHaveBeenCalled();
  });

  it("shows progress while Claude works, and cancelling ignores the answer", async () => {
    const answer = later();
    optimizeAction.mockReturnValue(answer.promise);
    const { user } = setup();
    const dialog = await openDialog(user);

    await user.click(submit(dialog));

    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "Claude is improving your prompt…",
    );
    expect(
      within(dialog).queryByRole("button", { name: "Optimize" }),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    // Back to the goal picker, to try again or close.
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
    expect(submit(dialog)).toBeEnabled();
    await act(async () => answer.resolve(success()));
    expect(push).not.toHaveBeenCalled();
  });

  it("counts the seconds, and says when it's taking a while", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    optimizeAction.mockReturnValue(later().promise);
    const { user } = setup(
      {},
      userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    );
    const dialog = await openDialog(user);
    await user.click(submit(dialog));

    act(() => vi.advanceTimersByTime(3_000));
    expect(dialog).toHaveTextContent("3 seconds · Usually under a minute");

    act(() => vi.advanceTimersByTime(45_000));
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "Still working. Long prompts can take a couple of minutes.",
    );
  });

  it("cancels when you close the dialog while Claude works", async () => {
    const answer = later();
    optimizeAction.mockReturnValue(answer.promise);
    const { user } = setup();
    const dialog = await openDialog(user);
    await user.click(submit(dialog));

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await act(async () => answer.resolve(success()));
    expect(push).not.toHaveBeenCalled();
  });

  it("shows why Claude couldn't do it, and lets you try again", async () => {
    optimizeAction.mockResolvedValueOnce({
      ok: false,
      error: "rate_limited",
      message: "Claude is busy right now. Try again in a minute.",
    });
    optimizeAction.mockResolvedValueOnce(success("run2"));
    const { user } = setup();
    const dialog = await openDialog(user);

    await user.click(submit(dialog));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Claude is busy right now. Try again in a minute.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/prompts/p1/optimizations/run2"),
    );
  });

  it("doesn't offer to try the same thing again after a refusal", async () => {
    optimizeAction.mockResolvedValue({
      ok: false,
      error: "refused",
      message: "Claude declined this request. Try rewording the prompt.",
    });
    const { user } = setup();
    const dialog = await openDialog(user);

    await user.click(submit(dialog));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Claude declined this request.",
    );
    expect(
      within(dialog).queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
    expect(submit(dialog)).toBeEnabled();
  });

  it("says so when the server can't be reached", async () => {
    optimizeAction.mockRejectedValue(new Error("Failed to fetch"));
    const { user } = setup();
    const dialog = await openDialog(user);

    await user.click(submit(dialog));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't reach the server. Check your connection and try again.",
    );
  });

  it("says so when the prompt was deleted", async () => {
    optimizeAction.mockResolvedValue({ ok: false, error: "not_found" });
    const { user } = setup();
    const dialog = await openDialog(user);

    await user.click(submit(dialog));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This prompt no longer exists. It may have been deleted.",
    );
  });

  it("explains upfront when the prompt is too long", async () => {
    const { user } = setup({ bodyLength: 12_001 });
    const dialog = await openDialog(user);

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "This prompt is 12,001 characters long, and the optimizer takes up to 12,000.",
    );
    expect(
      within(dialog).queryByRole("button", { name: "Optimize" }),
    ).not.toBeInTheDocument();
  });

  it("is off when the AI features aren't set up", () => {
    setup({ ready: false });
    expect(screen.getByRole("button", { name: "Optimize" })).toBeDisabled();
  });

  it("tries again from the same goal, replacing the suggestion", async () => {
    optimizeAction.mockResolvedValue(success("run2"));
    const { user } = setup({ goal: "a warmer tone", replaces: "run1" });

    await user.click(screen.getByRole("button", { name: "Try again" }));
    const dialog = await screen.findByRole("dialog", { name: "Try again" });
    expect(
      within(dialog).getByRole("radio", { name: "Something else" }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole("textbox", { name: "Your goal" }),
    ).toHaveValue("a warmer tone");
    await user.click(within(dialog).getByRole("button", { name: "Try again" }));

    expect(optimizeAction).toHaveBeenCalledWith("p1", {
      goal: "a warmer tone",
      replaces: "run1",
    });
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/prompts/p1/optimizations/run2"),
    );
  });

  it("starts from a preset goal used before", async () => {
    const { user } = setup({ goal: "shorter", replaces: "run1" });

    await user.click(screen.getByRole("button", { name: "Try again" }));
    const dialog = await screen.findByRole("dialog", { name: "Try again" });

    expect(
      within(dialog).getByRole("radio", { name: "Shorter" }),
    ).toBeChecked();
  });

  it("doesn't submit a form it's placed in", async () => {
    optimizeAction.mockResolvedValue(success());
    const onSubmit = vi.fn((event: { preventDefault(): void }) =>
      event.preventDefault(),
    );
    const user = userEvent.setup();
    render(
      <form onSubmit={onSubmit}>
        <OptimizeButton promptId="p1" bodyLength={120} ready />
      </form>,
    );
    const dialog = await openDialog(user);

    await user.click(submit(dialog));

    expect(optimizeAction).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
