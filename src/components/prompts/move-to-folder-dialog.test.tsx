import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { movePromptsAction } from "@/lib/prompts/actions";

import {
  type MovablePrompt,
  MoveToFolderDialog,
  movedMessage,
} from "./move-to-folder-dialog";

vi.mock("@/lib/prompts/actions", () => ({ movePromptsAction: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn() }),
}));

const moveAction = vi.mocked(movePromptsAction);

const folders = [
  { id: "work", path: "Work" },
  { id: "emails", path: "Work / Emails" },
  { id: "personal", path: "Personal" },
];

const one: MovablePrompt[] = [
  { id: "p1", title: "Follow-up email", folderId: "emails" },
];

beforeEach(() => {
  vi.clearAllMocks();
});

function renderDialog(prompts = one) {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  const onMoved = vi.fn();
  render(
    <>
      <MoveToFolderDialog
        open
        onOpenChange={onOpenChange}
        prompts={prompts}
        folders={folders}
        onMoved={onMoved}
      />
      <Toaster />
    </>,
  );
  const dialog = screen.getByRole("dialog");
  return {
    user,
    dialog,
    search: within(dialog).getByRole("combobox", { name: "Search folders" }),
    options: () =>
      within(dialog)
        .queryAllByRole("option")
        .map((option) => option.textContent),
    onOpenChange,
    onMoved,
  };
}

describe("MoveToFolderDialog", () => {
  it("lists Unfiled and every folder, with the current one unavailable", () => {
    const { dialog, options } = renderDialog();
    expect(dialog).toHaveAccessibleName("Move “Follow-up email” to…");
    expect(options()).toEqual([
      "UnfiledNot in any folder",
      "Work",
      "Work / EmailsCurrent",
      "Personal",
    ]);
    expect(
      within(dialog).getByRole("option", { name: /Work \/ Emails/ }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("filters folders as you type and moves to one with Enter", async () => {
    moveAction.mockResolvedValue({ ok: true, data: 1 });
    const { user, search, options, onOpenChange, onMoved } = renderDialog();

    await user.type(search, "pers");
    expect(options()).toEqual(["Personal"]);
    await user.keyboard("{Enter}");

    expect(moveAction).toHaveBeenCalledWith({
      ids: ["p1"],
      folderId: "personal",
    });
    expect(
      await screen.findByText("Moved “Follow-up email” to “Personal”."),
    ).toBeInTheDocument();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onMoved).toHaveBeenCalledWith("personal");
  });

  it("moves through the folders with the arrow keys, skipping the current one", async () => {
    moveAction.mockResolvedValue({ ok: true, data: 1 });
    const { user, dialog, search } = renderDialog();
    const highlighted = () =>
      within(dialog)
        .getAllByRole("option")
        .find((option) => option.getAttribute("aria-selected") === "true")
        ?.textContent;

    expect(highlighted()).toBe("UnfiledNot in any folder");
    await user.click(search);
    await user.keyboard("{ArrowDown}");
    expect(highlighted()).toBe("Work");
    await user.keyboard("{ArrowDown}");
    expect(highlighted()).toBe("Personal");
    await user.keyboard("{Enter}");
    expect(moveAction).toHaveBeenCalledWith({
      ids: ["p1"],
      folderId: "personal",
    });
  });

  it("moves out of every folder with Unfiled", async () => {
    moveAction.mockResolvedValue({ ok: true, data: 1 });
    const { user, dialog } = renderDialog();
    await user.click(within(dialog).getByRole("option", { name: /Unfiled/ }));
    expect(moveAction).toHaveBeenCalledWith({ ids: ["p1"], folderId: null });
  });

  it("moves several prompts, wherever they are now", async () => {
    moveAction.mockResolvedValue({ ok: true, data: 2 });
    const { user, dialog } = renderDialog([
      { id: "p1", title: "A", folderId: "emails" },
      { id: "p2", title: "B", folderId: null },
    ]);
    expect(dialog).toHaveAccessibleName("Move 2 prompts to…");
    // In different folders, so none of them is "current".
    expect(within(dialog).queryByText("Current")).toBeNull();

    await user.click(within(dialog).getByRole("option", { name: "Work" }));
    expect(moveAction).toHaveBeenCalledWith({
      ids: ["p1", "p2"],
      folderId: "work",
    });
    expect(
      await screen.findByText("Moved 2 prompts to “Work”."),
    ).toBeInTheDocument();
  });

  it("says when no folder matches", async () => {
    const { user, search, dialog } = renderDialog();
    await user.type(search, "zzz");
    expect(within(dialog).getByText("No folders match “zzz”.")).toBeVisible();
  });

  it("stays open with the reason when moving fails", async () => {
    moveAction.mockResolvedValue({ ok: false, error: "not_found" });
    const { user, dialog, onOpenChange } = renderDialog();
    await user.click(within(dialog).getByRole("option", { name: "Work" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This prompt no longer exists. It may have been deleted.",
    );
    await waitFor(() => expect(onOpenChange).not.toHaveBeenCalled());
  });
});

describe("movedMessage", () => {
  it("names one prompt, or counts several", () => {
    expect(movedMessage(one, 1, { id: "work", label: "Work / Emails" })).toBe(
      "Moved “Follow-up email” to “Work / Emails”.",
    );
    expect(movedMessage([...one, ...one], 2, { id: null, label: "" })).toBe(
      "Moved 2 prompts to Unfiled.",
    );
  });
});
