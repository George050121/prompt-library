import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import type { LibraryChoice } from "@/lib/library/types";
import {
  movePromptsAction,
  movePromptsToLibraryAction,
} from "@/lib/prompts/actions";
import { axeViolations } from "@/test/axe";
import { ownLibrary, workspaceLibrary } from "@/test/libraries";

import {
  type MovablePrompt,
  MoveToFolderDialog,
  movedMessage,
} from "./move-to-folder-dialog";

vi.mock("@/lib/prompts/actions", () => ({
  movePromptsAction: vi.fn(),
  movePromptsToLibraryAction: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn() }),
}));

const moveAction = vi.mocked(movePromptsAction);
const moveToLibraryAction = vi.mocked(movePromptsToLibraryAction);

const folders = [
  { id: "work", path: "Work" },
  { id: "emails", path: "Work / Emails" },
  { id: "personal", path: "Personal" },
];

const one: MovablePrompt[] = [
  { id: "p1", title: "Follow-up email", workspaceId: null, folderId: "emails" },
];

const own = [ownLibrary(folders)];
// Your library, and Design team with Ada and Grace.
const withDesign = [
  ownLibrary(folders),
  workspaceLibrary("design", "Design team", {
    folders: [{ id: "briefs", path: "Briefs" }],
    otherMembers: ["Ada", "Grace"],
  }),
];

beforeEach(() => {
  vi.clearAllMocks();
});

function renderDialog(prompts = one, libraries: LibraryChoice[] = own) {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  const onMoved = vi.fn();
  render(
    <>
      <MoveToFolderDialog
        open
        onOpenChange={onOpenChange}
        prompts={prompts}
        libraries={libraries}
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
    expect(onMoved).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: null, folderId: "personal" }),
    );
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
      { id: "p1", title: "A", workspaceId: null, folderId: "emails" },
      { id: "p2", title: "B", workspaceId: null, folderId: null },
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

describe("MoveToFolderDialog with workspaces", () => {
  it("lists each library's places under its name, with how many are in it", async () => {
    const { user, dialog, search, options } = renderDialog(one, withDesign);
    expect(
      within(dialog)
        .getAllByRole("group")
        .map((group) => group.getAttribute("aria-label")),
    ).toEqual(["Your library", "Design team, 3 members"]);
    const design = within(dialog).getByRole("group", { name: /^Design team/ });
    expect(
      within(design)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["UnfiledNot in any folder", "Briefs"]);
    expect(await axeViolations(document.body)).toEqual([]);

    // A workspace's name finds its places.
    await user.type(search, "design");
    expect(options()).toEqual(["UnfiledNot in any folder", "Briefs"]);
  });

  it("asks before sharing with a workspace, saying who will see it", async () => {
    moveToLibraryAction.mockResolvedValue({ ok: true, data: 1 });
    const { user, dialog, onMoved } = renderDialog(one, withDesign);

    await user.click(within(dialog).getByRole("option", { name: "Briefs" }));
    const ask = screen.getByRole("dialog", { name: "Share with Design team?" });
    expect(ask).toHaveAccessibleDescription(
      "Everyone in Design team will be able to see, change and use it: you, Ada and Grace.",
    );
    expect(moveToLibraryAction).not.toHaveBeenCalled();

    // Back to the list, and the same choice again.
    await user.click(within(ask).getByRole("button", { name: "Back" }));
    const list = screen.getByRole("dialog", {
      name: "Move “Follow-up email” to…",
    });
    await user.click(within(list).getByRole("option", { name: "Briefs" }));
    await user.click(
      screen.getByRole("button", { name: "Share with Design team" }),
    );

    expect(moveToLibraryAction).toHaveBeenCalledWith({
      ids: ["p1"],
      workspaceId: "design",
      folderId: "briefs",
    });
    expect(moveAction).not.toHaveBeenCalled();
    expect(
      await screen.findByText(
        "Moved “Follow-up email” to “Briefs” in Design team.",
      ),
    ).toBeInTheDocument();
    expect(onMoved).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "design", folderId: "briefs" }),
    );
  });

  it("asks before taking a prompt out of a workspace", async () => {
    moveToLibraryAction.mockResolvedValue({ ok: true, data: 1 });
    const { user, dialog } = renderDialog(
      [{ id: "p1", title: "Brief", workspaceId: "design", folderId: null }],
      withDesign,
    );

    await user.click(within(dialog).getByRole("option", { name: "Personal" }));
    const ask = screen.getByRole("dialog", { name: "Move to your library?" });
    expect(ask).toHaveAccessibleDescription(
      "Only you will see it. It leaves Design team, so the other people there won’t see it any more.",
    );
    await user.click(
      within(ask).getByRole("button", { name: "Move to your library" }),
    );
    expect(moveToLibraryAction).toHaveBeenCalledWith({
      ids: ["p1"],
      workspaceId: null,
      folderId: "personal",
    });
  });

  it("moves within a workspace without asking", async () => {
    moveAction.mockResolvedValue({ ok: true, data: 1 });
    const { user, dialog } = renderDialog(
      [{ id: "p1", title: "Brief", workspaceId: "design", folderId: null }],
      withDesign,
    );
    // Its Unfiled is where it is now.
    const design = within(dialog).getByRole("group", { name: /^Design team/ });
    expect(
      within(design).getByRole("option", { name: /Unfiled/ }),
    ).toHaveAttribute("aria-disabled", "true");

    await user.click(within(design).getByRole("option", { name: "Briefs" }));
    expect(moveAction).toHaveBeenCalledWith({
      ids: ["p1"],
      folderId: "briefs",
    });
    expect(moveToLibraryAction).not.toHaveBeenCalled();
  });
});

describe("movedMessage", () => {
  it("names one prompt, or counts several", () => {
    expect(
      movedMessage(one, 1, {
        workspaceId: null,
        folderId: "work",
        label: "Work / Emails",
      }),
    ).toBe("Moved “Follow-up email” to “Work / Emails”.");
    expect(
      movedMessage([...one, ...one], 2, {
        workspaceId: null,
        folderId: null,
        label: "Unfiled",
      }),
    ).toBe("Moved 2 prompts to Unfiled.");
  });

  it("says which workspace they went to", () => {
    expect(
      movedMessage(
        one,
        1,
        { workspaceId: "design", folderId: null, label: "Unfiled" },
        "Design team",
      ),
    ).toBe("Moved “Follow-up email” to Unfiled in Design team.");
  });
});
