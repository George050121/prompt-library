import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PaletteResults } from "@/lib/palette/types";

import { CommandPalette } from "./command-palette";

const recent: PaletteResults = {
  prompts: [
    {
      id: "p1",
      title: "Plan my week",
      body: "Plan it",
      folder: "Personal",
      workspace: null,
    },
  ],
  folders: [],
};

const found: PaletteResults = {
  prompts: [
    {
      id: "p2",
      title: "Summarize notes",
      body: "Summarize {{notes}}",
      folder: "Work",
      workspace: null,
    },
    {
      id: "p3",
      title: "Summary email",
      body: "Write it",
      folder: null,
      workspace: null,
    },
  ],
  folders: [{ id: "f1", path: "Work / Summaries", workspace: null }],
};

let fetchMock: ReturnType<typeof vi.fn>;

function answer(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
}

beforeEach(() => {
  fetchMock = vi.fn((url: string) => {
    const query = new URL(url, "http://localhost").searchParams.get("q");
    if (!query) return answer(recent);
    if (query.startsWith("summ")) return answer(found);
    return answer({ prompts: [], folders: [] });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPalette() {
  const props = {
    onOpenChange: vi.fn(),
    onNavigate: vi.fn(),
    onCopy: vi.fn(),
    onAction: vi.fn(),
  };
  const user = userEvent.setup();
  render(<CommandPalette open {...props} />);
  const input = screen.getByRole("combobox", {
    name: "Search prompts, folders and actions",
  });
  return { user, input, ...props };
}

const options = () =>
  screen.getAllByRole("option").map((option) => option.textContent);

const selected = () =>
  screen
    .getAllByRole("option")
    .find((option) => option.getAttribute("aria-selected") === "true")
    ?.textContent;

describe("CommandPalette", () => {
  it("shows recent prompts and every action when it opens", async () => {
    renderPalette();
    const recentGroup = await screen.findByRole("group", {
      name: "Recent prompts",
    });
    expect(within(recentGroup).getByRole("option")).toHaveTextContent(
      "Plan my week",
    );
    const actions = screen.getByRole("group", { name: "Actions" });
    expect(within(actions).getAllByRole("option")).toHaveLength(11);
    expect(selected()).toContain("Plan my week");
  });

  it("searches as you type", async () => {
    const { user, input } = renderPalette();
    await user.type(input, "summ");

    await screen.findByRole("group", { name: "Folders" });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/palette?q=summ",
      expect.anything(),
    );
    expect(options()).toEqual([
      "Summarize notesWork",
      "Summary email",
      "Work / Summaries",
      "Search the library for “summ”",
    ]);
  });

  it("moves with the arrow keys and opens the highlighted result", async () => {
    const { user, input, onNavigate } = renderPalette();
    await user.type(input, "summ");
    await screen.findByRole("group", { name: "Folders" });

    await user.keyboard("{ArrowDown}");
    expect(selected()).toBe("Summary email");
    expect(input).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Summary email" }).id,
    );
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(selected()).toBe("Search the library for “summ”");

    await user.keyboard("{Enter}");
    expect(onNavigate).toHaveBeenCalledWith("/?q=summ");
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
    expect(onNavigate).toHaveBeenLastCalledWith("/folders/f1");
  });

  it("copies the highlighted prompt with Ctrl+Enter, or the Copy button", async () => {
    const { user, input, onCopy, onNavigate } = renderPalette();
    await user.type(input, "summ");
    await screen.findByRole("group", { name: "Folders" });

    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onCopy).toHaveBeenCalledWith(found.prompts[0]);

    await user.click(screen.getByRole("button", { name: /^Copy/ }));
    expect(onCopy).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: /^Open/ }));
    expect(onNavigate).toHaveBeenCalledWith("/prompts/p2");
  });

  it("puts actions first when the search starts their names", async () => {
    const { user, input, onAction, onNavigate } = renderPalette();
    await user.type(input, "short");
    await waitFor(() => expect(options()[0]).toContain("Keyboard shortcuts"));
    await user.keyboard("{Enter}");
    expect(onAction).toHaveBeenCalledWith("shortcuts");

    await user.clear(input);
    await user.type(input, "sett");
    await waitFor(() => expect(selected()).toBe("Settings"));
    await user.keyboard("{Enter}");
    expect(onNavigate).toHaveBeenCalledWith("/settings");
  });

  it("says when no prompts or folders match", async () => {
    const { user, input } = renderPalette();
    await user.type(input, "zebra");
    expect(
      await screen.findByText("No prompts or folders match “zebra”."),
    ).toBeInTheDocument();
    // Searching the whole library is still offered.
    expect(options()).toEqual(["Search the library for “zebra”"]);
  });

  it("says when searching fails", async () => {
    fetchMock.mockImplementation(() =>
      answer({ message: "You've been signed out." }, 401),
    );
    renderPalette();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You've been signed out.",
    );
  });
});
