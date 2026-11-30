import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import {
  acceptOptimizationAction,
  discardOptimizationAction,
} from "@/lib/optimizations/actions";

import { ReviewActions } from "./review-actions";

vi.mock("@/lib/optimizations/actions", () => ({
  acceptOptimizationAction: vi.fn(),
  discardOptimizationAction: vi.fn(),
  optimizePromptAction: vi.fn(),
}));

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

const accept = vi.mocked(acceptOptimizationAction);
const discard = vi.mocked(discardOptimizationAction);

beforeEach(() => {
  vi.clearAllMocks();
});

function setup() {
  const user = userEvent.setup();
  render(
    <>
      <ReviewActions
        promptId="p1"
        runId="r1"
        goal="shorter"
        bodyLength={120}
        aiReady
      />
      <Toaster />
    </>,
  );
  return { user };
}

describe("ReviewActions", () => {
  it("accepts the suggestion, says which version it saved, and opens the prompt", async () => {
    accept.mockResolvedValue({ ok: true, data: { version: 3, changed: true } });
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Accept" }));

    expect(accept).toHaveBeenCalledWith("p1", "r1");
    expect(await screen.findByText("Saved as version 3.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "To undo it, restore the earlier version from the prompt's history.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/prompts/p1"));
  });

  it("says so when the prompt already had that text", async () => {
    accept.mockResolvedValue({
      ok: true,
      data: { version: 2, changed: false },
    });
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Accept" }));

    expect(
      await screen.findByText("Your prompt already matches this suggestion."),
    ).toBeInTheDocument();
  });

  it("discards the suggestion and opens the prompt", async () => {
    discard.mockResolvedValue({ ok: true });
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Discard" }));

    expect(discard).toHaveBeenCalledWith("p1", "r1");
    expect(
      await screen.findByText(
        "Suggestion discarded. Your prompt is unchanged.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/prompts/p1"));
  });

  it("says when the suggestion was already decided, and refreshes the page", async () => {
    accept.mockResolvedValue({
      ok: false,
      error: "decided",
      status: "DISCARDED",
    });
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Accept" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This suggestion was already discarded.",
    );
    expect(refresh).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Accept" })).toBeEnabled();
  });

  it("says when the suggestion is gone", async () => {
    discard.mockResolvedValue({ ok: false, error: "not_found" });
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Discard" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This suggestion no longer exists. Its prompt may have been deleted.",
    );
  });

  it("says so when the server can't be reached", async () => {
    accept.mockRejectedValue(new Error("Failed to fetch"));
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Accept" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't reach the server. Check your connection and try again.",
    );
  });

  it("offers to edit the suggestion first, or try again", () => {
    setup();

    expect(screen.getByRole("link", { name: "Edit first" })).toHaveAttribute(
      "href",
      "/prompts/p1/edit?optimization=r1",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });
});
