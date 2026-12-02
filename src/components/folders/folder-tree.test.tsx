import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { type FolderNode, treeOptions } from "@/lib/folder-tree";
import { axeViolations } from "@/test/axe";
import { ownLibrary } from "@/test/libraries";
import {
  createFolderAction,
  deleteFolderAction,
  moveFolderAction,
  renameFolderAction,
} from "@/lib/folders/actions";

import { deletedMessage } from "./delete-folder-dialog";
import { FolderTree } from "./folder-tree";

vi.mock("@/lib/folders/actions", () => ({
  createFolderAction: vi.fn(),
  renameFolderAction: vi.fn(),
  deleteFolderAction: vi.fn(),
  moveFolderAction: vi.fn(),
  moveFolderToLibraryAction: vi.fn(),
}));

const replace = vi.fn();
const refresh = vi.fn();
const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
}));

const createAction = vi.mocked(createFolderAction);
const renameAction = vi.mocked(renameFolderAction);
const deleteAction = vi.mocked(deleteFolderAction);
const moveAction = vi.mocked(moveFolderAction);

const folder = (
  id: string,
  name: string,
  parentId: string | null,
  promptCount: number,
  children: FolderNode[] = [],
): FolderNode => ({ id, name, parentId, promptCount, children });

// Work (2) > Emails (3) > Drafts (0), and Personal (1).
const tree = [
  folder("work", "Work", null, 2, [
    folder("emails", "Emails", "work", 3, [
      folder("drafts", "Drafts", "emails", 0),
    ]),
  ]),
  folder("personal", "Personal", null, 1),
];

const folderData = { id: "new", name: "New", parentId: null, sortOrder: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  navigation.pathname = "/";
  document.cookie = "open_folders=; max-age=0; path=/";
});

function renderTree({
  folders = tree,
  initialOpen = [],
}: { folders?: FolderNode[]; initialOpen?: string[] } = {}) {
  const user = userEvent.setup();
  render(
    <SidebarProvider>
      <FolderTree
        tree={folders}
        initialOpen={initialOpen}
        unfiledCount={4}
        libraries={[ownLibrary(treeOptions(folders))]}
      />
      <Toaster />
    </SidebarProvider>,
  );
  return { user };
}

const link = (name: RegExp | string) => screen.getByRole("link", { name });
const queryLink = (name: RegExp | string) =>
  screen.queryByRole("link", { name });

async function openMenu(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(screen.getByRole("button", { name: `More for “${name}”` }));
  return screen.findByRole("menu");
}

describe("FolderTree", () => {
  it("has no accessibility problems, open or with a menu showing", async () => {
    const { user } = renderTree({ initialOpen: ["work"] });
    expect(await axeViolations(document.body)).toEqual([]);

    await openMenu(user, "Work");
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("lists the top-level folders with their prompt counts", () => {
    renderTree();
    expect(link("Work 2 prompts")).toHaveAttribute("href", "/folders/work");
    expect(link("Personal 1 prompt")).toHaveAttribute(
      "href",
      "/folders/personal",
    );
    // Subfolders stay hidden until their folder is opened.
    expect(queryLink(/^Emails/)).toBeNull();
  });

  it("opens and closes folders, and remembers the open ones", async () => {
    const { user } = renderTree();
    const toggle = screen.getByRole("button", {
      name: "Show the folders in “Work”",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(link("Emails 3 prompts")).toBeVisible();
    expect(document.cookie).toContain("open_folders=work");

    await user.click(
      screen.getByRole("button", { name: "Hide the folders in “Work”" }),
    );
    expect(queryLink(/^Emails/)).toBeNull();
    expect(document.cookie).not.toContain("open_folders=work");
  });

  it("starts with the folders that were open last time", () => {
    renderTree({ initialOpen: ["work"] });
    expect(link("Emails 3 prompts")).toBeVisible();
  });

  it("highlights the open folder and opens its parents", () => {
    navigation.pathname = "/folders/drafts";
    renderTree();
    expect(link("Drafts 0 prompts")).toHaveAttribute("aria-current", "page");
    expect(link("Work 2 prompts")).not.toHaveAttribute("aria-current");
  });

  it("shows an empty state when there are no folders", () => {
    renderTree({ folders: [] });
    expect(screen.getByText("No folders yet")).toBeInTheDocument();
    // With no folders, every prompt is unfiled, so there's no Unfiled link.
    expect(queryLink(/^Unfiled/)).toBeNull();
  });

  it("links to the prompts in no folder, after the folders", () => {
    navigation.pathname = "/unfiled";
    renderTree();
    const unfiled = link("Unfiled 4 prompts");
    expect(unfiled).toHaveAttribute("href", "/unfiled");
    expect(unfiled).toHaveAttribute("aria-current", "page");
    expect(link("Personal 1 prompt")).not.toHaveAttribute("aria-current");
  });
});

describe("creating folders", () => {
  it("creates a top-level folder from New folder", async () => {
    createAction.mockResolvedValue({
      ok: true,
      data: { ...folderData, name: "Projects" },
    });
    const { user } = renderTree();

    await user.click(screen.getByRole("button", { name: "New folder" }));
    const input = screen.getByRole("textbox", {
      name: "Name for the new folder",
    });
    expect(input).toHaveFocus();
    await user.type(input, "Projects{Enter}");

    expect(createAction).toHaveBeenCalledWith({
      name: "Projects",
      parentId: null,
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("textbox", { name: "Name for the new folder" }),
      ).toBeNull(),
    );
    expect(
      await screen.findByText("Created folder “Projects”"),
    ).toBeInTheDocument();
  });

  it("keeps the name open with the reason when it can't be saved", async () => {
    createAction.mockResolvedValue({
      ok: false,
      error: "invalid",
      fieldErrors: {
        name: ["There’s already a folder called “work” at the top level."],
      },
    });
    const { user } = renderTree();

    await user.click(screen.getByRole("button", { name: "New folder" }));
    const input = screen.getByRole("textbox", {
      name: "Name for the new folder",
    });
    await user.type(input, "work{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "There’s already a folder called “work” at the top level.",
    );
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveFocus();
  });

  it("cancels with Escape, or when the name is left empty", async () => {
    const { user } = renderTree();

    await user.click(screen.getByRole("button", { name: "New folder" }));
    await user.type(
      screen.getByRole("textbox", { name: "Name for the new folder" }),
      "Projects{Escape}",
    );
    expect(screen.queryByRole("textbox")).toBeNull();

    await user.click(screen.getByRole("button", { name: "New folder" }));
    await user.click(link("Personal 1 prompt"));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(createAction).not.toHaveBeenCalled();
  });

  it("creates a subfolder from the folder's menu", async () => {
    createAction.mockResolvedValue({ ok: true, data: folderData });
    const { user } = renderTree();

    const menu = await openMenu(user, "Personal");
    await user.click(
      within(menu).getByRole("menuitem", { name: "New subfolder" }),
    );
    const input = await screen.findByRole("textbox", {
      name: "Name for the new folder in “Personal”",
    });
    await waitFor(() => expect(input).toHaveFocus());
    await user.type(input, "Recipes{Enter}");

    expect(createAction).toHaveBeenCalledWith({
      name: "Recipes",
      parentId: "personal",
    });
  });

  it("doesn't offer a subfolder past the nesting limit", async () => {
    let deepest = folder("level-10", "Level 10", "level-9", 0);
    for (let level = 9; level >= 1; level--) {
      deepest = folder(
        `level-${level}`,
        `Level ${level}`,
        level > 1 ? `level-${level - 1}` : null,
        0,
        [deepest],
      );
    }
    const { user } = renderTree({
      folders: [deepest],
      initialOpen: Array.from({ length: 10 }, (_, i) => `level-${i + 1}`),
    });

    const menu = await openMenu(user, "Level 10");
    expect(
      within(menu).getByRole("menuitem", {
        name: "Folders nest 10 levels at most",
      }),
    ).toHaveAttribute("aria-disabled", "true");
  });
});

describe("moving folders from the menu", () => {
  const moved = { id: "x", name: "X", parentId: null, sortOrder: 0 };

  it("moves a folder up or down among its siblings", async () => {
    moveAction.mockResolvedValue({ ok: true, data: moved });
    const { user } = renderTree();

    let menu = await openMenu(user, "Work");
    expect(
      within(menu).getByRole("menuitem", { name: "Move up" }),
    ).toHaveAttribute("aria-disabled", "true");
    await user.click(within(menu).getByRole("menuitem", { name: "Move down" }));
    expect(moveAction).toHaveBeenCalledWith("work", {
      parentId: null,
      position: 1,
    });

    menu = await openMenu(user, "Personal");
    expect(
      within(menu).getByRole("menuitem", { name: "Move down" }),
    ).toHaveAttribute("aria-disabled", "true");
    await user.click(within(menu).getByRole("menuitem", { name: "Move up" }));
    expect(moveAction).toHaveBeenLastCalledWith("personal", {
      parentId: null,
      position: 0,
    });
  });

  it("moves a folder into another one, or to the top level, with Move to…", async () => {
    moveAction.mockResolvedValue({ ok: true, data: moved });
    const { user } = renderTree({ initialOpen: ["work"] });

    const menu = await openMenu(user, "Emails");
    await user.click(within(menu).getByRole("menuitem", { name: "Move to…" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Move “Emails” to…",
    });
    // Not itself or its subfolders, and where it is now can't be chosen.
    expect(
      within(dialog)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Top levelNot in another folder", "WorkCurrent", "Personal"]);

    await user.click(within(dialog).getByRole("option", { name: /Top level/ }));
    expect(moveAction).toHaveBeenCalledWith("emails", { parentId: null });
    expect(
      await screen.findByText("Moved “Emails” to the top level."),
    ).toBeInTheDocument();
  });

  it("says why a move didn't work", async () => {
    moveAction.mockResolvedValue({
      ok: false,
      error: "invalid",
      fieldErrors: { parentId: ["Folders can only nest 10 levels deep."] },
    });
    const { user } = renderTree();

    const menu = await openMenu(user, "Work");
    await user.click(within(menu).getByRole("menuitem", { name: "Move down" }));
    expect(
      await screen.findByText("Folders can only nest 10 levels deep."),
    ).toBeInTheDocument();
  });
});

describe("renaming folders", () => {
  it("renames a folder in place from its menu", async () => {
    renameAction.mockResolvedValue({
      ok: true,
      data: { ...folderData, id: "work", name: "Job" },
    });
    const { user } = renderTree();

    const menu = await openMenu(user, "Work");
    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));
    const input = await screen.findByRole<HTMLInputElement>("textbox", {
      name: "New name for “Work”",
    });
    await waitFor(() => expect(input).toHaveFocus());
    // The old name is selected, so typing replaces it.
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 4]);
    await user.keyboard("Job{Enter}");

    expect(renameAction).toHaveBeenCalledWith("work", { name: "Job" });
    expect(await screen.findByText("Renamed to “Job”")).toBeInTheDocument();
  });

  it("saves nothing when the name didn't change", async () => {
    const { user } = renderTree();

    const menu = await openMenu(user, "Work");
    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));
    const input = await screen.findByRole("textbox", {
      name: "New name for “Work”",
    });
    await waitFor(() => expect(input).toHaveFocus());
    await user.keyboard("{Enter}");

    expect(renameAction).not.toHaveBeenCalled();
    expect(link("Work 2 prompts")).toBeInTheDocument();
  });

  it("opens the menu on right-click", async () => {
    const { user } = renderTree();
    await user.pointer({
      keys: "[MouseRight]",
      target: link("Personal 1 prompt"),
    });
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });
});

describe("deleting folders", () => {
  it("deletes an empty folder after asking", async () => {
    deleteAction.mockResolvedValue({
      ok: true,
      data: { contents: "move", subfolders: 0, prompts: 0 },
    });
    const { user } = renderTree({
      folders: [folder("empty", "Empty", null, 0)],
    });

    const menu = await openMenu(user, "Empty");
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete “Empty”?",
    });
    expect(dialog).toHaveTextContent("This folder is empty.");
    expect(within(dialog).queryByRole("radio")).toBeNull();

    await user.click(
      within(dialog).getByRole("button", { name: "Delete folder" }),
    );
    expect(deleteAction).toHaveBeenCalledWith("empty", { contents: "move" });
    expect(await screen.findByText("Deleted “Empty”.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("keeps what's inside by default, moving it to the parent", async () => {
    deleteAction.mockResolvedValue({
      ok: true,
      data: { contents: "move", subfolders: 1, prompts: 3 },
    });
    const { user } = renderTree({ initialOpen: ["work"] });

    const menu = await openMenu(user, "Emails");
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "It has 3 prompts and 1 subfolder. What should happen to them?",
    );
    expect(
      within(dialog).getByRole("radio", { name: /Keep what’s inside/ }),
    ).toBeChecked();
    expect(dialog).toHaveTextContent(
      "Its prompts and subfolders move to “Work”.",
    );

    await user.click(
      within(dialog).getByRole("button", { name: "Delete folder" }),
    );
    expect(deleteAction).toHaveBeenCalledWith("emails", { contents: "move" });
    expect(
      await screen.findByText(
        "Deleted “Emails”. 3 prompts and 1 folder moved to “Work”.",
      ),
    ).toBeInTheDocument();
  });

  it("can delete what's inside, and leaves the page of a deleted folder", async () => {
    deleteAction.mockResolvedValue({
      ok: true,
      data: { contents: "trash", subfolders: 2, prompts: 5 },
    });
    navigation.pathname = "/folders/drafts";
    const { user } = renderTree();

    const menu = await openMenu(user, "Work");
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    const trash = within(dialog).getByRole("radio", {
      name: /Delete what’s inside/,
    });
    expect(trash).toHaveAccessibleName(
      expect.stringContaining(
        "5 prompts move to the trash, where they can be restored for 30 days, outside any folder. 2 subfolders are deleted.",
      ),
    );
    await user.click(trash);
    await user.click(
      within(dialog).getByRole("button", { name: "Delete folder" }),
    );

    expect(deleteAction).toHaveBeenCalledWith("work", { contents: "trash" });
    // The open folder, Drafts, was inside Work, so it's gone too.
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(refresh).toHaveBeenCalled();
    expect(
      await screen.findByText("Deleted “Work”. 5 prompts moved to the trash."),
    ).toBeInTheDocument();
  });

  it("shows why a delete failed and stays open", async () => {
    deleteAction.mockRejectedValue(new Error("offline"));
    const { user } = renderTree();

    const menu = await openMenu(user, "Personal");
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete folder" }),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't delete the folder. Check your connection and try again.",
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("deletedMessage", () => {
  it("says what moved where", () => {
    expect(
      deletedMessage("Work", "the top level", {
        contents: "move",
        subfolders: 2,
        prompts: 1,
      }),
    ).toBe("Deleted “Work”. 1 prompt and 2 folders moved to the top level.");
    expect(
      deletedMessage("Work", "“Projects”", {
        contents: "move",
        subfolders: 0,
        prompts: 0,
      }),
    ).toBe("Deleted “Work”.");
    expect(
      deletedMessage("Work", "the top level", {
        contents: "trash",
        subfolders: 3,
        prompts: 1,
      }),
    ).toBe("Deleted “Work”. 1 prompt moved to the trash.");
  });
});
