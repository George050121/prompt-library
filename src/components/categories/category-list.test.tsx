import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import {
  createCategoryAction,
  deleteCategoryAction,
  updateCategoryAction,
} from "@/lib/categories/actions";
import type { CategoryWithCount } from "@/lib/categories/service";
import { axeViolations } from "@/test/axe";

import { CategoryList } from "./category-list";

vi.mock("@/lib/categories/actions", () => ({
  createCategoryAction: vi.fn(),
  updateCategoryAction: vi.fn(),
  deleteCategoryAction: vi.fn(),
}));

const replace = vi.fn();
const refresh = vi.fn();
const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
}));

const createAction = vi.mocked(createCategoryAction);
const updateAction = vi.mocked(updateCategoryAction);
const deleteAction = vi.mocked(deleteCategoryAction);

const category = (
  id: string,
  name: string,
  color: string,
  promptCount: number,
): CategoryWithCount => ({ id, name, color, sortOrder: 0, promptCount });

const categories = [
  category("writing", "Writing", "blue", 3),
  category("other", "Other", "gray", 0),
];

const saved = { id: "x", name: "X", color: "red", sortOrder: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  navigation.pathname = "/";
});

function renderList(list = categories) {
  const user = userEvent.setup();
  render(
    <SidebarProvider>
      <CategoryList categories={list} />
      <Toaster />
    </SidebarProvider>,
  );
  return { user };
}

async function openMenu(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(screen.getByRole("button", { name: `More for “${name}”` }));
  return screen.findByRole("menu");
}

describe("CategoryList", () => {
  it("has no accessibility problems", async () => {
    renderList();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("links each category to its prompts, with a count", () => {
    renderList();
    expect(
      screen.getByRole("link", { name: "Writing 3 prompts" }),
    ).toHaveAttribute("href", "/categories/writing");
    expect(
      screen.getByRole("link", { name: "Other 0 prompts" }),
    ).toBeInTheDocument();
  });

  it("highlights the category whose page is open", () => {
    navigation.pathname = "/categories/other";
    renderList();
    expect(
      screen.getByRole("link", { name: "Other 0 prompts" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("link", { name: "Writing 3 prompts" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("shows an empty state with no categories", () => {
    renderList([]);
    expect(screen.getByText("No categories yet")).toBeInTheDocument();
  });

  it("creates a category from New category", async () => {
    createAction.mockResolvedValue({
      ok: true,
      data: { ...saved, name: "Data" },
    });
    const { user } = renderList();

    await user.click(screen.getByRole("button", { name: "New category" }));
    await user.type(
      screen.getByRole("textbox", { name: "Name for the new category" }),
      "Data{Enter}",
    );
    expect(createAction).toHaveBeenCalledWith({ name: "Data" });
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(
      await screen.findByText("Created category “Data”"),
    ).toBeInTheDocument();
  });

  it("shows why a name can't be used", async () => {
    createAction.mockResolvedValue({
      ok: false,
      error: "invalid",
      fieldErrors: { name: ["There’s already a category called “writing”."] },
    });
    const { user } = renderList();

    await user.click(screen.getByRole("button", { name: "New category" }));
    await user.type(
      screen.getByRole("textbox", { name: "Name for the new category" }),
      "writing{Enter}",
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "There’s already a category called “writing”.",
    );
  });

  it("renames a category in place", async () => {
    updateAction.mockResolvedValue({
      ok: true,
      data: { ...saved, name: "Docs" },
    });
    const { user } = renderList();

    const menu = await openMenu(user, "Writing");
    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));
    const input = await screen.findByRole("textbox", {
      name: "New name for “Writing”",
    });
    await waitFor(() => expect(input).toHaveFocus());
    await user.keyboard("Docs{Enter}");
    expect(updateAction).toHaveBeenCalledWith("writing", { name: "Docs" });
    expect(await screen.findByText("Renamed to “Docs”")).toBeInTheDocument();
  });

  it("changes a category's color", async () => {
    updateAction.mockResolvedValue({ ok: true, data: saved });
    const { user } = renderList();

    const menu = await openMenu(user, "Writing");
    await user.click(within(menu).getByRole("menuitem", { name: "Color" }));
    const blue = await screen.findByRole("menuitemradio", { name: "Blue" });
    expect(blue).toHaveAttribute("aria-checked", "true");
    // A plain click: the menu ignores a pointer release that comes right
    // after a submenu opens, as user-event's instant one does.
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Teal" }));
    await waitFor(() =>
      expect(updateAction).toHaveBeenCalledWith("writing", { color: "teal" }),
    );
  });

  it("deletes a category after saying how many prompts use it", async () => {
    deleteAction.mockResolvedValue({ ok: true, data: { prompts: 3 } });
    navigation.pathname = "/categories/writing";
    const { user } = renderList();

    const menu = await openMenu(user, "Writing");
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete “Writing”?",
    });
    expect(dialog).toHaveTextContent(
      "3 prompts use it. They keep everything else and just won’t have a category.",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Delete category" }),
    );

    expect(deleteAction).toHaveBeenCalledWith("writing");
    expect(await screen.findByText("Deleted “Writing”.")).toBeInTheDocument();
    // Its page was open, so it moves on before refreshing.
    expect(replace).toHaveBeenCalledWith("/");
    expect(refresh).toHaveBeenCalled();
  });

  it("says so when a category no longer exists", async () => {
    deleteAction.mockResolvedValue({ ok: false, error: "not_found" });
    const { user } = renderList();

    const menu = await openMenu(user, "Other");
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("No prompts use it.");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete category" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This category no longer exists. It may have been deleted.",
    );
  });
});
