import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import {
  addTagToPromptsAction,
  deletePromptsAction,
  movePromptsAction,
  restorePromptsAction,
  setPromptsCategoryAction,
} from "@/lib/prompts/actions";
import type { PromptDTO } from "@/lib/prompts/service";
import { ownLibrary } from "@/test/libraries";

import { tagMessage } from "./bulk-actions-bar";
import { PromptList } from "./prompt-list";

vi.mock("@/lib/prompts/actions", () => ({
  addTagToPromptsAction: vi.fn(),
  deletePromptsAction: vi.fn(),
  movePromptsAction: vi.fn(),
  recordPromptCopyAction: vi.fn(),
  restorePromptsAction: vi.fn(),
  setPromptsCategoryAction: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const addTagAction = vi.mocked(addTagToPromptsAction);
const deleteAction = vi.mocked(deletePromptsAction);
const moveAction = vi.mocked(movePromptsAction);
const restoreAction = vi.mocked(restorePromptsAction);
const categoryAction = vi.mocked(setPromptsCategoryAction);

const now = new Date("2026-11-22T12:00:00Z");

const prompt = (id: string, title: string): PromptDTO => ({
  id,
  workspaceId: null,
  workspace: null,
  title,
  body: `${title} text`,
  description: null,
  folder: null,
  category: null,
  tags: [],
  isFavorite: false,
  usageCount: 0,
  lastUsedAt: null,
  versionCount: 1,
  createdAt: now,
  updatedAt: now,
});

const prompts = [
  prompt("a", "Alpha"),
  prompt("b", "Bravo"),
  prompt("c", "Charlie"),
  prompt("d", "Delta"),
];

const options = {
  folders: [{ id: "work", path: "Work" }],
  categories: [{ id: "writing", name: "Writing", color: "blue" }],
  tags: [{ id: "email", name: "email" }],
};

beforeEach(() => {
  vi.clearAllMocks();
});

function renderList() {
  const user = userEvent.setup();
  render(
    <>
      <PromptList
        prompts={prompts}
        now={now}
        options={options}
        libraries={[ownLibrary(options.folders)]}
      />
      <Toaster />
    </>,
  );
  const box = (title: string) =>
    screen.getByRole("checkbox", { name: `Select “${title}”` });
  const checked = () =>
    prompts
      .filter((item) => (box(item.title) as HTMLInputElement).checked)
      .map((item) => item.id);
  return { user, box, checked };
}

async function select(
  user: ReturnType<typeof userEvent.setup>,
  box: (title: string) => HTMLElement,
  ...titles: string[]
) {
  for (const title of titles) await user.click(box(title));
  return screen.getByRole("toolbar");
}

describe("selecting prompts", () => {
  it("checks rows one at a time, or a range with Shift", async () => {
    const { user, box, checked } = renderList();
    expect(screen.queryByRole("toolbar")).toBeNull();

    await user.click(box("Alpha"));
    await user.keyboard("{Shift>}");
    await user.click(box("Charlie"));
    await user.keyboard("{/Shift}");
    expect(checked()).toEqual(["a", "b", "c"]);
    expect(screen.getByText("3 of 4 selected")).toBeInTheDocument();
    expect(screen.getByRole("toolbar")).toHaveAccessibleName(
      "Actions for 3 prompts",
    );

    await user.click(box("Bravo"));
    expect(checked()).toEqual(["a", "c"]);
  });

  it("selects and clears the whole page", async () => {
    const { user, checked } = renderList();
    const all = screen.getByRole("checkbox", { name: "Select all" });

    await user.click(all);
    expect(checked()).toEqual(["a", "b", "c", "d"]);
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(checked()).toEqual([]);
    expect(screen.queryByRole("toolbar")).toBeNull();
  });
});

describe("the actions bar", () => {
  it("moves the selected prompts to a folder", async () => {
    moveAction.mockResolvedValue({ ok: true, data: 2 });
    const { user, box, checked } = renderList();
    const bar = await select(user, box, "Alpha", "Delta");

    await user.click(within(bar).getByRole("button", { name: "Move to…" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Move 2 prompts to…",
    });
    await user.click(within(dialog).getByRole("option", { name: "Work" }));

    expect(moveAction).toHaveBeenCalledWith({
      ids: ["a", "d"],
      folderId: "work",
    });
    await waitFor(() => expect(checked()).toEqual([]));
  });

  it("adds a tag to the selected prompts", async () => {
    addTagAction.mockResolvedValue({
      ok: true,
      data: { added: 1, alreadyTagged: 1, full: 0 },
    });
    const { user, box, checked } = renderList();
    const bar = await select(user, box, "Alpha", "Bravo");

    await user.click(within(bar).getByRole("button", { name: "Add tag" }));
    await user.click(await screen.findByRole("menuitem", { name: "#email" }));

    expect(addTagAction).toHaveBeenCalledWith({
      ids: ["a", "b"],
      tagId: "email",
    });
    expect(
      await screen.findByText(
        "Added #email to 1 prompt. 1 prompt already had it.",
      ),
    ).toBeInTheDocument();
    // The selection clears just after the message shows.
    await waitFor(() => expect(checked()).toEqual([]));
  });

  it("sets or clears the category of the selected prompts", async () => {
    categoryAction.mockResolvedValue({ ok: true, data: 1 });
    const { user, box } = renderList();

    let bar = await select(user, box, "Charlie");
    await user.click(within(bar).getByRole("button", { name: "Set category" }));
    await user.click(await screen.findByRole("menuitem", { name: "Writing" }));
    expect(categoryAction).toHaveBeenCalledWith({
      ids: ["c"],
      categoryId: "writing",
    });
    expect(
      await screen.findByText("Set the category of 1 prompt to Writing."),
    ).toBeInTheDocument();

    bar = await select(user, box, "Charlie");
    await user.click(within(bar).getByRole("button", { name: "Set category" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "No category" }),
    );
    expect(categoryAction).toHaveBeenLastCalledWith({
      ids: ["c"],
      categoryId: null,
    });
  });

  it("moves the selected prompts to the trash after asking, with Undo", async () => {
    deleteAction.mockResolvedValue({ ok: true, data: 2 });
    restoreAction.mockResolvedValue({ ok: true, data: 2 });
    const { user, box } = renderList();
    const bar = await select(user, box, "Bravo", "Charlie");

    await user.click(within(bar).getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete 2 prompts?",
    });
    expect(deleteAction).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Move to trash" }),
    );

    expect(deleteAction).toHaveBeenCalledWith({ ids: ["b", "c"] });
    await screen.findByText("Moved 2 prompts to the trash");
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(restoreAction).toHaveBeenCalledWith({ ids: ["b", "c"] });
    expect(await screen.findByText("Restored 2 prompts")).toBeInTheDocument();
  });

  it("keeps the selection and says why when an action fails", async () => {
    categoryAction.mockResolvedValue({ ok: false, error: "not_found" });
    const { user, box, checked } = renderList();
    const bar = await select(user, box, "Alpha");

    await user.click(within(bar).getByRole("button", { name: "Set category" }));
    await user.click(await screen.findByRole("menuitem", { name: "Writing" }));

    expect(
      await screen.findByText(
        "These prompts no longer exist. They may have been deleted.",
      ),
    ).toBeInTheDocument();
    expect(checked()).toEqual(["a"]);
  });
});

describe("tagMessage", () => {
  it("says what happened to each prompt", () => {
    expect(tagMessage("email", { added: 3, alreadyTagged: 0, full: 0 })).toBe(
      "Added #email to 3 prompts.",
    );
    expect(tagMessage("email", { added: 0, alreadyTagged: 2, full: 1 })).toBe(
      "Nothing to add. 2 prompts already had it. 1 prompt already has the most tags allowed.",
    );
  });
});
