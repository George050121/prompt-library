import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { createWorkspaceAction } from "@/lib/workspaces/actions";
import type { WorkspaceSummary } from "@/lib/workspaces/service";
import { axeViolations } from "@/test/axe";

import { NewWorkspaceButton } from "./new-workspace-button";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => router,
}));

vi.mock("@/lib/workspaces/actions", () => ({
  createWorkspaceAction: vi.fn(),
}));

const create = vi.mocked(createWorkspaceAction);

beforeEach(() => {
  router.push.mockClear();
  create.mockReset();
});

function renderButton() {
  const user = userEvent.setup();
  render(
    <>
      <NewWorkspaceButton />
      <Toaster />
    </>,
  );
  return user;
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Create a workspace" }));
  return screen.findByRole("dialog", { name: "New workspace" });
}

describe("NewWorkspaceButton", () => {
  it("makes a workspace and opens its Members page to invite people", async () => {
    create.mockResolvedValue({
      ok: true,
      data: { id: "w1", name: "Design team" } as WorkspaceSummary,
    });
    const user = renderButton();
    const dialog = await openDialog(user);

    const name = screen.getByRole("textbox", { name: "Name" });
    expect(name).toHaveFocus();
    await user.type(name, "  Design   team ");
    await user.click(screen.getByRole("button", { name: "Create workspace" }));

    // The name is tidied before it's sent, as the server would.
    expect(create).toHaveBeenCalledWith({ name: "Design team" });
    expect(await screen.findByText("Created “Design team”")).toBeVisible();
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith("/workspaces/w1/members"),
    );
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  });

  it("asks for a name before making anything", async () => {
    const user = renderButton();
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Create workspace" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Give the workspace a name.",
    );
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("stays open with the reason when the server says no", async () => {
    create.mockResolvedValue({
      ok: false,
      error: "invalid",
      fieldErrors: { name: ["Workspace names can be up to 50 characters."] },
    });
    const user = renderButton();
    const dialog = await openDialog(user);

    await user.type(screen.getByRole("textbox", { name: "Name" }), "Team");
    await user.click(screen.getByRole("button", { name: "Create workspace" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Workspace names can be up to 50 characters.",
    );
    expect(dialog).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("says to check the connection when the request fails", async () => {
    create.mockRejectedValue(new Error("offline"));
    const user = renderButton();
    await openDialog(user);

    await user.type(screen.getByRole("textbox", { name: "Name" }), "Team");
    await user.click(screen.getByRole("button", { name: "Create workspace" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't create the workspace. Check your connection and try again.",
    );
  });

  it("has no accessibility problems axe can find, open", async () => {
    const user = renderButton();
    const dialog = await openDialog(user);

    expect(await axeViolations(dialog)).toEqual([]);
  });
});
