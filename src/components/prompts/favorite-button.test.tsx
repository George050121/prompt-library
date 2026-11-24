import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import {
  type ActionResult,
  setPromptFavoriteAction,
} from "@/lib/prompts/actions";

import { FavoriteButton } from "./favorite-button";

vi.mock("@/lib/prompts/actions", () => ({
  setPromptFavoriteAction: vi.fn(),
}));

const action = vi.mocked(setPromptFavoriteAction);

beforeEach(() => {
  action.mockReset();
});

const prompt = (isFavorite: boolean) => ({
  id: "p1",
  title: "Plan my week",
  isFavorite,
});

function renderButton(isFavorite: boolean) {
  const user = userEvent.setup();
  const view = render(
    <>
      <FavoriteButton prompt={prompt(isFavorite)} />
      <Toaster />
    </>,
  );
  const button = screen.getByRole("button", {
    name: "Favorite “Plan my week”",
  });
  return {
    user,
    button,
    // The page refreshing after the action, with the saved state.
    refresh: (saved: boolean) =>
      view.rerender(
        <>
          <FavoriteButton prompt={prompt(saved)} />
          <Toaster />
        </>,
      ),
  };
}

/** An action call that finishes when the test says. */
function pending() {
  let finish: (result: ActionResult<null>) => void = () => {};
  action.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return (result: ActionResult<null>) => finish(result);
}

describe("FavoriteButton", () => {
  it("stars a prompt at once, before it's saved", async () => {
    const finish = pending();
    const { user, button, refresh } = renderButton(false);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveAttribute("title", "Add to favorites");

    await user.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveAttribute("title", "Remove from favorites");
    expect(action).toHaveBeenCalledWith("p1", true);

    finish({ ok: true, data: null });
    refresh(true);
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
  });

  it("unstars a prompt", async () => {
    action.mockResolvedValue({ ok: true, data: null });
    const { user, button } = renderButton(true);
    await user.click(button);
    expect(action).toHaveBeenCalledWith("p1", false);
  });

  it("goes back and says so when the prompt is gone", async () => {
    action.mockResolvedValue({ ok: false, error: "not_found" });
    const { user, button } = renderButton(false);
    await user.click(button);
    expect(
      await screen.findByText(
        "Couldn't star “Plan my week”. It's no longer in your library.",
      ),
    ).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("goes back and says so when it can't reach the server", async () => {
    action.mockRejectedValue(new Error("Failed to fetch"));
    const { user, button } = renderButton(true);
    await user.click(button);
    expect(
      await screen.findByText(
        "Couldn't unstar “Plan my week”. Check your connection and try again.",
      ),
    ).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-pressed", "true");
  });
});
