import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FolderNode } from "@/lib/folder-tree";
import {
  type LibraryFilters,
  type LibraryParams,
  NO_FILTERS,
} from "@/lib/library-params";

import { LibraryFilterBar } from "./library-filters";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => router,
}));

const folder = (
  id: string,
  name: string,
  children: FolderNode[] = [],
  parentId: string | null = null,
): FolderNode => ({ id, name, parentId, promptCount: 1, children });

const folders = [
  folder("work", "Work", [folder("emails", "Emails", [], "work")]),
  folder("personal", "Personal"),
];
const categories = [
  { id: "writing", name: "Writing", color: "blue" },
  { id: "coding", name: "Coding", color: "emerald" },
];
const tags = [
  { id: "email", name: "email" },
  { id: "seo", name: "seo" },
  { id: "tone", name: "tone" },
];

beforeEach(() => {
  router.push.mockClear();
});

function renderBar(
  filters: Partial<LibraryFilters> = {},
  params: Partial<LibraryParams> = {},
) {
  const user = userEvent.setup();
  render(
    <LibraryFilterBar
      params={{
        view: "grid",
        page: 3,
        subfolders: false,
        ...params,
        filters: { ...NO_FILTERS, ...filters },
      }}
      folders={folders}
      categories={categories}
      tags={tags}
    />,
  );
  return { user };
}

const pushed = () => router.push.mock.lastCall?.[0];

async function openMenu(
  user: ReturnType<typeof userEvent.setup>,
  name: string | RegExp,
) {
  await user.click(screen.getByRole("button", { name }));
  return screen.findByRole("menu");
}

describe("LibraryFilterBar", () => {
  it("shows each filter, and Clear filters only once one is set", () => {
    renderBar();
    const bar = screen.getByRole("group", { name: "Filters" });
    expect(
      within(bar)
        .getAllByRole("button")
        .map(
          (button) => button.getAttribute("aria-label") ?? button.textContent,
        ),
    ).toEqual(["Folder", "Category", "Tags", "Favorites only"]);
  });

  it("says what each filter is set to", () => {
    renderBar({
      folder: "emails",
      category: null,
      tags: ["email", "seo"],
      match: "all",
      favorites: true,
    });
    expect(
      screen.getByRole("button", { name: "Folder: Emails" }),
    ).toHaveAttribute("title", "Work / Emails");
    expect(
      screen.getByRole("button", { name: "Category: No category" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tags: #email and #seo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Favorites only" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Clear filters" }),
    ).toBeInTheDocument();
  });

  it("filters by a folder from the tree, back on the first page", async () => {
    const { user } = renderBar({}, { view: "list" });
    const menu = await openMenu(user, "Folder");
    expect(
      within(menu)
        .getAllByRole("menuitemradio")
        .map((item) => item.getAttribute("aria-label") ?? item.textContent),
    ).toEqual(["Any folder", "No folder", "Work", "Work / Emails", "Personal"]);
    await user.click(
      within(menu).getByRole("menuitemradio", { name: "Work / Emails" }),
    );
    expect(pushed()).toBe("/?folder=emails&view=list");
    expect(router.push).toHaveBeenCalledWith(expect.any(String), {
      scroll: false,
    });
  });

  it("offers subfolders only for a folder that has some", async () => {
    const { user } = renderBar({ folder: "work" });
    let menu = await openMenu(user, "Folder: Work");
    await user.click(
      within(menu).getByRole("menuitemcheckbox", {
        name: "Include subfolders",
      }),
    );
    expect(pushed()).toBe("/?folder=work&subfolders=1");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    menu = await openMenu(user, "Folder: Work");
    await user.click(
      within(menu).getByRole("menuitemradio", { name: "Personal" }),
    );
    expect(pushed()).toBe("/?folder=personal");
  });

  it("drops subfolders when switching to a folder without any", async () => {
    const { user } = renderBar({ folder: "work" }, { subfolders: true });
    const menu = await openMenu(user, "Folder: Work");
    await user.click(
      within(menu).getByRole("menuitemradio", { name: "No folder" }),
    );
    expect(pushed()).toBe("/?folder=none");
  });

  it("filters by a category, or by none", async () => {
    const { user } = renderBar({ tags: ["email"] });
    const menu = await openMenu(user, "Category");
    await user.click(
      within(menu).getByRole("menuitemradio", { name: "No category" }),
    );
    expect(pushed()).toBe("/?category=none&tag=email");
  });

  it("adds and removes tags, and matches any or all of them", async () => {
    const { user } = renderBar({ tags: ["email"] });
    const menu = await openMenu(user, "Tags: #email");
    await user.click(
      within(menu).getByRole("menuitemcheckbox", { name: "#seo" }),
    );
    expect(pushed()).toBe("/?tag=email&tag=seo");
    await user.click(
      within(menu).getByRole("menuitemcheckbox", { name: "#email" }),
    );
    expect(pushed()).toBe("/");
    // The menu stays open to pick more.
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.click(
      within(menu).getByRole("menuitemradio", { name: "All of these tags" }),
    );
    expect(pushed()).toBe("/?tag=email&match=all");
  });

  it("names a few tags and counts the rest", () => {
    renderBar({ tags: ["email", "seo", "tone"] });
    expect(
      screen.getByRole("button", { name: "Tags: #email or 2 more" }),
    ).toBeInTheDocument();
  });

  it("turns favorites only on and off", async () => {
    const { user } = renderBar();
    await user.click(screen.getByRole("button", { name: "Favorites only" }));
    expect(pushed()).toBe("/?favorites=1");
  });

  it("clears every filter but keeps the view, and moves focus to Folder", async () => {
    const { user } = renderBar(
      { folder: "work", tags: ["email"], favorites: true },
      { view: "list", subfolders: true },
    );
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(pushed()).toBe("/?view=list");
    expect(screen.getByRole("button", { name: /^Folder/ })).toHaveFocus();
  });
});
