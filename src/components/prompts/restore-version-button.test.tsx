import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { restoreVersionAction } from "@/lib/prompts/actions";

import { RestoreVersionButton } from "./restore-version-button";

vi.mock("@/lib/prompts/actions", () => ({ restoreVersionAction: vi.fn() }));

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const restoreAction = vi.mocked(restoreVersionAction);

beforeEach(() => {
  vi.clearAllMocks();
});

async function confirmRestore() {
  const user = userEvent.setup();
  render(
    <>
      <RestoreVersionButton promptId="p1" version={2} view="split" />
      <Toaster />
    </>,
  );
  await user.click(
    screen.getByRole("button", { name: "Restore this version" }),
  );
  const dialog = await screen.findByRole("alertdialog", {
    name: "Restore version 2?",
  });
  return { user, dialog };
}

describe("RestoreVersionButton", () => {
  it("does nothing if you cancel", async () => {
    const { user, dialog } = await confirmRestore();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(restoreAction).not.toHaveBeenCalled();
  });

  it("restores the version and opens the new current one", async () => {
    restoreAction.mockResolvedValue({
      ok: true,
      data: { version: 5, restored: true },
    });
    const { user, dialog } = await confirmRestore();

    await user.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(restoreAction).toHaveBeenCalledWith("p1", 2);
    expect(
      await screen.findByText("Restored version 2 as version 5."),
    ).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith(
      "/prompts/p1/history?version=5&view=split",
      { scroll: false },
    );
  });

  it("says when the prompt already matched that version", async () => {
    restoreAction.mockResolvedValue({
      ok: true,
      data: { version: 4, restored: false },
    });
    const { user, dialog } = await confirmRestore();

    await user.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(
      await screen.findByText("The prompt already matches version 2."),
    ).toBeInTheDocument();
  });

  it("explains a failure and stays open", async () => {
    restoreAction.mockRejectedValue(new Error("Failed to fetch"));
    const { user, dialog } = await confirmRestore();

    await user.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn't restore this version. Check your connection and try again.",
    );
    expect(replace).not.toHaveBeenCalled();
  });

  it("says so when the version no longer exists", async () => {
    restoreAction.mockResolvedValue({ ok: false, error: "not_found" });
    const { user, dialog } = await confirmRestore();

    await user.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This prompt or version no longer exists.",
    );
  });
});
