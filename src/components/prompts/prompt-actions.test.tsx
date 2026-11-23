import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  deletePromptAndOpenLibraryAction,
  duplicatePromptAction,
  recordPromptCopyAction,
} from "@/lib/prompts/actions";

import { PromptActions } from "./prompt-actions";

vi.mock("@/lib/prompts/actions", () => ({
  duplicatePromptAction: vi.fn(),
  deletePromptAndOpenLibraryAction: vi.fn(),
  recordPromptCopyAction: vi.fn(),
}));

const duplicateAction = vi.mocked(duplicatePromptAction);
const deleteAction = vi.mocked(deletePromptAndOpenLibraryAction);
const recordCopyAction = vi.mocked(recordPromptCopyAction);

const prompt = {
  id: "p1",
  title: "Follow-up email",
  body: "Write a follow-up email to {{name}}.",
};

beforeEach(() => {
  vi.clearAllMocks();
  recordCopyAction.mockResolvedValue({ ok: true, data: null });
});

describe("PromptActions", () => {
  async function openMenu() {
    const user = userEvent.setup();
    render(<PromptActions prompt={prompt} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    return { user, menu: await screen.findByRole("menu") };
  }

  it("links Edit to the edit page", () => {
    render(<PromptActions prompt={prompt} />);
    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      "/prompts/p1/edit",
    );
  });

  it("links to the version history and marks Move as coming soon", async () => {
    const { menu } = await openMenu();

    expect(
      within(menu).getByRole("menuitem", { name: "Version history" }),
    ).toHaveAttribute("href", "/prompts/p1/history");
    const move = within(menu).getByRole("menuitem", { name: /Move to folder/ });
    expect(move).toHaveAttribute("aria-disabled", "true");
    expect(move).toHaveTextContent("Coming soon");
  });

  it("duplicates the prompt", async () => {
    // On success the action redirects to the copy, which the client sees as
    // the call never returning normally; a pending promise stands in for that.
    duplicateAction.mockReturnValue(new Promise(() => {}));
    const { user, menu } = await openMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "Duplicate" }));

    expect(duplicateAction).toHaveBeenCalledWith("p1");
    expect(await screen.findByText("Duplicating…")).toBeInTheDocument();
  });

  it("explains why duplicating failed", async () => {
    duplicateAction.mockResolvedValue({ ok: false, error: "not_found" });
    const { user, menu } = await openMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "Duplicate" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This prompt no longer exists.",
    );
  });

  it("asks before deleting, and does nothing on Cancel", async () => {
    const { user, menu } = await openMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete this prompt?",
    });
    expect(dialog).toHaveTextContent("“Follow-up email” moves to the trash.");

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(deleteAction).not.toHaveBeenCalled();
  });

  it("deletes after you confirm", async () => {
    deleteAction.mockReturnValue(new Promise(() => {}));
    const { user, menu } = await openMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(deleteAction).toHaveBeenCalledWith("p1");
    expect(
      await within(dialog).findByRole("button", { name: "Deleting…" }),
    ).toBeDisabled();
  });

  it("says so when deleting fails", async () => {
    deleteAction.mockRejectedValue(new Error("Failed to fetch"));
    const { user, menu } = await openMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't delete the prompt. Check your connection and try again.",
    );
  });
});
