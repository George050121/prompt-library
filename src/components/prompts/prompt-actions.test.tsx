import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import {
  deletePromptAndOpenLibraryAction,
  duplicatePromptAction,
  recordPromptCopyAction,
} from "@/lib/prompts/actions";

import { CopyButton } from "./copy-button";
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

describe("CopyButton", () => {
  function renderWithToaster(writeText: () => Promise<void>) {
    const user = userEvent.setup();
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(
      <>
        <CopyButton prompt={prompt} />
        <Toaster />
      </>,
    );
    return user;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("copies the text, confirms it in a toast and counts the copy", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = renderWithToaster(writeText);

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(writeText).toHaveBeenCalledWith(prompt.body);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(
      await screen.findByText("Copied “Follow-up email”"),
    ).toBeInTheDocument();
    expect(recordCopyAction).toHaveBeenCalledWith("p1");
  });

  it("still shows the copy as done when counting it fails", async () => {
    recordCopyAction.mockRejectedValue(new Error("Failed to fetch"));
    const user = renderWithToaster(vi.fn().mockResolvedValue(undefined));

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(
      await screen.findByText("Copied “Follow-up email”"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't/)).not.toBeInTheDocument();
  });

  it("says so when the browser blocks the clipboard, and doesn't count it", async () => {
    const user = renderWithToaster(
      vi.fn().mockRejectedValue(new Error("Not allowed")),
    );

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(
      screen.getByRole("button", { name: "Couldn't copy" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Couldn't copy. Your browser blocked access to the clipboard.",
      ),
    ).toBeInTheDocument();
    expect(recordCopyAction).not.toHaveBeenCalled();
  });

  it("names the prompt on the icon-only button", () => {
    render(<CopyButton prompt={prompt} iconOnly />);
    expect(
      screen.getByRole("button", { name: "Copy “Follow-up email”" }),
    ).toBeInTheDocument();
  });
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

  it("marks Move and Version history as coming soon", async () => {
    const { menu } = await openMenu();

    for (const name of [/Move to folder/, /Version history/]) {
      const item = within(menu).getByRole("menuitem", { name });
      expect(item).toHaveAttribute("aria-disabled", "true");
      expect(item).toHaveTextContent("Coming soon");
    }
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
