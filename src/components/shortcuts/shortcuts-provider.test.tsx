import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { setLeaveGuard } from "@/lib/leave-guard";
import { SHORTCUT_GROUPS } from "@/lib/shortcuts";

import { ShortcutsProvider, useShortcuts } from "./shortcuts-provider";

vi.mock("@/lib/prompts/actions", () => ({
  recordPromptCopyAction: vi.fn().mockResolvedValue({ ok: true, data: null }),
}));

const push = vi.fn();
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ prompts: [], folders: [] }), {
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function ShowShortcutsButton() {
  const { openShortcuts } = useShortcuts();
  return <button onClick={openShortcuts}>Show shortcuts</button>;
}

function renderApp() {
  const user = userEvent.setup();
  render(
    <SidebarProvider>
      <ShortcutsProvider>
        <label>
          Notes <input />
        </label>
        <ShowShortcutsButton />
      </ShortcutsProvider>
    </SidebarProvider>,
  );
  return user;
}

describe("ShortcutsProvider", () => {
  it("opens a new prompt with N", async () => {
    const user = renderApp();
    await user.keyboard("n");
    expect(push).toHaveBeenCalledWith("/prompts/new");
  });

  it("leaves N alone while typing in a field", async () => {
    const user = renderApp();
    await user.type(screen.getByRole("textbox", { name: "Notes" }), "n");
    expect(push).not.toHaveBeenCalled();
  });

  it("does nothing with N on the new prompt page", async () => {
    window.history.replaceState(null, "", "/prompts/new");
    const user = renderApp();
    await user.keyboard("n");
    expect(push).not.toHaveBeenCalled();
  });

  it("asks before leaving unsaved changes", async () => {
    const guard = vi.fn(() => false);
    const release = setLeaveGuard(guard);
    const user = renderApp();
    await user.keyboard("n");
    expect(guard).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
    release();
  });

  it("lists every shortcut with ?, or from a button", async () => {
    const user = renderApp();
    await user.keyboard("?");
    const dialog = await screen.findByRole("dialog", {
      name: "Keyboard shortcuts",
    });
    for (const group of SHORTCUT_GROUPS) {
      for (const shortcut of group.shortcuts) {
        expect(
          within(dialog).getAllByText(shortcut.description).length,
        ).toBeGreaterThan(0);
      }
    }
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: "Show shortcuts" }));
    expect(
      await screen.findByRole("dialog", { name: "Keyboard shortcuts" }),
    ).toBeInTheDocument();
  });

  it("opens and closes the command palette with Ctrl+K, even from a field", async () => {
    const user = renderApp();
    await user.click(screen.getByRole("textbox", { name: "Notes" }));
    await user.keyboard("{Control>}k{/Control}");
    const input = await screen.findByRole("combobox", {
      name: "Search prompts, folders and actions",
    });
    await waitFor(() => expect(input).toHaveFocus());

    await user.keyboard("{Control>}k{/Control}");
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull());
  });

  it("doesn't open the palette on top of another dialog", async () => {
    const user = renderApp();
    await user.keyboard("?");
    await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
