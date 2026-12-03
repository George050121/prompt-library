import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import {
  copyToMyLibraryAction,
  deletePromptAction,
  duplicatePromptAction,
  recordPromptCopyAction,
  restorePromptAction,
} from "@/lib/prompts/actions";
import { ownLibrary } from "@/test/libraries";

import { PromptActions } from "./prompt-actions";

vi.mock("@/lib/prompts/actions", () => ({
  copyToMyLibraryAction: vi.fn(),
  duplicatePromptAction: vi.fn(),
  deletePromptAction: vi.fn(),
  restorePromptAction: vi.fn(),
  recordPromptCopyAction: vi.fn(),
}));

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push, replace }),
}));

const copyAction = vi.mocked(copyToMyLibraryAction);
const duplicateAction = vi.mocked(duplicatePromptAction);
const deleteAction = vi.mocked(deletePromptAction);
const restoreAction = vi.mocked(restorePromptAction);
const recordCopyAction = vi.mocked(recordPromptCopyAction);

const prompt = {
  id: "p1",
  title: "Follow-up email",
  body: "Write a follow-up email to {{name}}.",
  workspaceId: null,
  folder: { id: "emails", name: "Emails" },
};

// A prompt in a workspace.
const shared = { ...prompt, id: "p2", workspaceId: "w1", folder: null };

const folders = [
  { id: "work", path: "Work" },
  { id: "emails", path: "Work / Emails" },
];

beforeEach(() => {
  vi.clearAllMocks();
  recordCopyAction.mockResolvedValue({ ok: true, data: null });
});

describe("PromptActions", () => {
  async function openMenu(shown: typeof prompt | typeof shared = prompt) {
    const user = userEvent.setup();
    render(
      <>
        <PromptActions prompt={shown} libraries={[ownLibrary(folders)]} />
        <Toaster />
      </>,
    );
    await user.click(screen.getByRole("button", { name: "More actions" }));
    return { user, menu: await screen.findByRole("menu") };
  }

  it("links Edit to the edit page", () => {
    render(<PromptActions prompt={prompt} libraries={[ownLibrary(folders)]} />);
    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      "/prompts/p1/edit",
    );
  });

  it("opens the editor with E, and fills in and copies with C", async () => {
    const user = userEvent.setup();
    render(<PromptActions prompt={prompt} libraries={[ownLibrary(folders)]} />);

    await user.keyboard("e");
    expect(push).toHaveBeenCalledWith("/prompts/p1/edit");

    // The prompt has a variable, so C opens the form to fill it in.
    await user.keyboard("c");
    expect(
      await screen.findByRole("dialog", { name: "Fill in and copy" }),
    ).toBeInTheDocument();
    // In the form, letters are typed, not shortcuts.
    await user.keyboard("e");
    expect(push).toHaveBeenCalledOnce();
  });

  it("links to the version history", async () => {
    const { menu } = await openMenu();

    expect(
      within(menu).getByRole("menuitem", { name: "Version history" }),
    ).toHaveAttribute("href", "/prompts/p1/history");
  });

  it("opens Move to… with the prompt's current folder marked", async () => {
    const { user, menu } = await openMenu();
    await user.click(within(menu).getByRole("menuitem", { name: "Move to…" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Move “Follow-up email” to…",
    });
    expect(
      within(dialog).getByRole("option", { name: /Work \/ Emails/ }),
    ).toHaveAttribute("aria-disabled", "true");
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

  it("only offers Copy to my library for a workspace's prompt", async () => {
    const { menu } = await openMenu();
    expect(
      within(menu).queryByRole("menuitem", { name: "Copy to my library" }),
    ).not.toBeInTheDocument();
  });

  it("copies a workspace's prompt to the user's library and opens the copy", async () => {
    let finish!: (result: { ok: true; data: { id: string } }) => void;
    copyAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user, menu } = await openMenu(shared);

    await user.click(
      within(menu).getByRole("menuitem", { name: "Copy to my library" }),
    );
    expect(copyAction).toHaveBeenCalledWith("p2");
    expect(await screen.findByText("Copying…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More actions" })).toBeDisabled();

    finish({ ok: true, data: { id: "copy1" } });
    expect(
      await screen.findByText("Copied “Follow-up email” to your library"),
    ).toBeInTheDocument();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/prompts/copy1"));
  });

  it("explains why copying to the user's library failed", async () => {
    copyAction.mockResolvedValue({ ok: false, error: "not_found" });
    const { user, menu } = await openMenu(shared);

    await user.click(
      within(menu).getByRole("menuitem", { name: "Copy to my library" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This prompt no longer exists.",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("says so when copying can't reach the server", async () => {
    copyAction.mockRejectedValue(new Error("Failed to fetch"));
    const { user, menu } = await openMenu(shared);

    await user.click(
      within(menu).getByRole("menuitem", { name: "Copy to my library" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't copy the prompt. Check your connection and try again.",
    );
  });

  it("asks before deleting, and does nothing on Cancel", async () => {
    const { user, menu } = await openMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete this prompt?",
    });
    expect(dialog).toHaveTextContent(
      "“Follow-up email” moves to the trash. You can restore it from there for 30 days.",
    );

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(deleteAction).not.toHaveBeenCalled();
  });

  it("waits while deleting", async () => {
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

  it("moves it to the trash, offers Undo and opens the library", async () => {
    deleteAction.mockResolvedValue({ ok: true, data: null });
    restoreAction.mockResolvedValue({ ok: true, data: null });
    const { user, menu } = await openMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(deleteAction).toHaveBeenCalledWith("p1");
    expect(
      await screen.findByText("Moved “Follow-up email” to the trash"),
    ).toBeInTheDocument();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));

    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(restoreAction).toHaveBeenCalledWith("p1");
    expect(
      await screen.findByText("Restored “Follow-up email”"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(push).toHaveBeenCalledWith("/prompts/p1");
  });

  it("says so when Undo can't restore the prompt", async () => {
    deleteAction.mockResolvedValue({ ok: true, data: null });
    restoreAction.mockResolvedValue({ ok: false, error: "not_found" });
    const { user, menu } = await openMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Undo" }));

    expect(
      await screen.findByText(
        "Couldn't undo. The prompt is no longer in the trash.",
      ),
    ).toBeInTheDocument();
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
