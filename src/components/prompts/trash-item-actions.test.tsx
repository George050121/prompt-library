import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import {
  deletePromptForeverAction,
  restorePromptAction,
} from "@/lib/prompts/actions";

import { TrashItemActions } from "./trash-item-actions";

vi.mock("@/lib/prompts/actions", () => ({
  restorePromptAction: vi.fn(),
  deletePromptForeverAction: vi.fn(),
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const restoreAction = vi.mocked(restorePromptAction);
const deleteForeverAction = vi.mocked(deletePromptForeverAction);

const prompt = { id: "p1", title: "Old draft", versionCount: 3 };

function renderActions() {
  const user = userEvent.setup();
  render(
    <>
      <TrashItemActions prompt={prompt} />
      <Toaster />
    </>,
  );
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TrashItemActions", () => {
  it("restores the prompt and offers to open it", async () => {
    restoreAction.mockResolvedValue({ ok: true, data: null });
    const user = renderActions();

    await user.click(
      screen.getByRole("button", { name: "Restore “Old draft”" }),
    );

    expect(restoreAction).toHaveBeenCalledWith("p1");
    expect(await screen.findByText("Restored “Old draft”")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(push).toHaveBeenCalledWith("/prompts/p1");
  });

  it("says so when the prompt is no longer in the trash", async () => {
    restoreAction.mockResolvedValue({ ok: false, error: "not_found" });
    const user = renderActions();

    await user.click(screen.getByRole("button", { name: /Restore/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This prompt is no longer in the trash.",
    );
  });

  it("asks before deleting forever, and does nothing on Cancel", async () => {
    const user = renderActions();

    await user.click(
      screen.getByRole("button", { name: "Delete forever: “Old draft”" }),
    );
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete this prompt forever?",
    });
    expect(dialog).toHaveTextContent(
      "“Old draft” and its 3 versions will be deleted for good. This can’t be undone.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(deleteForeverAction).not.toHaveBeenCalled();
  });

  it("deletes forever after you confirm", async () => {
    deleteForeverAction.mockResolvedValue({ ok: true, data: null });
    const user = renderActions();

    await user.click(
      screen.getByRole("button", { name: "Delete forever: “Old draft”" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete forever" }),
    );

    expect(deleteForeverAction).toHaveBeenCalledWith("p1");
    expect(
      await screen.findByText("Deleted “Old draft” for good"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
  });

  it("explains a failed delete", async () => {
    deleteForeverAction.mockRejectedValue(new Error("Failed to fetch"));
    const user = renderActions();

    await user.click(
      screen.getByRole("button", { name: "Delete forever: “Old draft”" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete forever" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't delete it. Check your connection and try again.",
    );
  });
});
