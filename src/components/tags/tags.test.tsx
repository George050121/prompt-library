import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import {
  deleteTagAction,
  mergeTagsAction,
  renameTagAction,
} from "@/lib/tags/actions";
import type { TagWithCount } from "@/lib/tags/service";
import { axeViolations } from "@/test/axe";

import { SIDEBAR_TAGS, TagLinks } from "./tag-links";
import { TagManager } from "./tag-manager";

vi.mock("@/lib/tags/actions", () => ({
  renameTagAction: vi.fn(),
  mergeTagsAction: vi.fn(),
  deleteTagAction: vi.fn(),
}));

const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => navigation.pathname,
}));

const renameAction = vi.mocked(renameTagAction);
const mergeAction = vi.mocked(mergeTagsAction);
const deleteAction = vi.mocked(deleteTagAction);

const tag = (id: string, promptCount: number): TagWithCount => ({
  id,
  name: id,
  promptCount,
});

const tags = [tag("email", 3), tag("mail", 1), tag("seo", 0)];

beforeEach(() => {
  vi.clearAllMocks();
  navigation.pathname = "/";
});

function renderManager(list = tags) {
  const user = userEvent.setup();
  render(
    <>
      <TagManager tags={list} />
      <Toaster />
    </>,
  );
  return { user };
}

async function openMenu(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(screen.getByRole("button", { name: `More for #${name}` }));
  return screen.findByRole("menu");
}

describe("TagManager", () => {
  it("has no accessibility problems", async () => {
    renderManager();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("lists every tag with how many prompts have it", () => {
    renderManager();
    const list = screen.getByRole("list", { name: "Tags" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["#email3 prompts", "#mail1 prompt", "#seo0 prompts"]);
    expect(screen.getByRole("link", { name: "#email" })).toHaveAttribute(
      "href",
      "/tags/email",
    );
  });

  it("filters the tags as you type", async () => {
    const { user } = renderManager();
    await user.type(
      screen.getByRole("searchbox", { name: "Filter tags" }),
      "#ma",
    );
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["#email", "#mail"],
    );
    await user.type(screen.getByRole("searchbox"), "x");
    expect(screen.getByText("No tags match “#max”.")).toBeInTheDocument();
  });

  it("shows an empty state with no tags", () => {
    renderManager([]);
    expect(screen.getByText("No tags yet")).toBeInTheDocument();
  });

  it("renames a tag in place", async () => {
    renameAction.mockResolvedValue({
      ok: true,
      data: { id: "seo", name: "x" },
    });
    const { user } = renderManager();

    const menu = await openMenu(user, "seo");
    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));
    const input = await screen.findByRole("textbox", {
      name: "New name for #seo",
    });
    await waitFor(() => expect(input).toHaveFocus());
    await user.keyboard("Search{Enter}");
    expect(renameAction).toHaveBeenCalledWith("seo", { name: "Search" });
  });

  it("merges a tag into another", async () => {
    mergeAction.mockResolvedValue({ ok: true, data: { prompts: 1 } });
    const { user } = renderManager();

    const menu = await openMenu(user, "mail");
    await user.click(
      within(menu).getByRole("menuitem", { name: "Merge into…" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Merge #mail into…",
    });
    const merge = within(dialog).getByRole("button", { name: "Merge" });
    expect(merge).toBeDisabled();
    // Every tag but itself.
    const select = within(dialog).getByRole("combobox", { name: "Merge into" });
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Choose a tag", "#email (3 prompts)", "#seo (0 prompts)"]);

    await user.selectOptions(select, "email");
    await user.click(merge);
    expect(mergeAction).toHaveBeenCalledWith("mail", { targetId: "email" });
    expect(
      await screen.findByText(
        "Merged #mail into #email. 1 prompt now has #email.",
      ),
    ).toBeInTheDocument();
  });

  it("deletes a tag after saying how many prompts have it", async () => {
    deleteAction.mockResolvedValue({ ok: true, data: { prompts: 3 } });
    const { user } = renderManager();

    const menu = await openMenu(user, "email");
    await user.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Delete #email?",
    });
    expect(dialog).toHaveTextContent(
      "It’s on 3 prompts. They keep everything else.",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Delete tag" }),
    );

    await waitFor(() => expect(deleteAction).toHaveBeenCalledWith("email"));
    expect(await screen.findByText("Deleted #email.")).toBeInTheDocument();
  });
});

describe("TagLinks", () => {
  function renderLinks(list: TagWithCount[]) {
    render(
      <SidebarProvider>
        <TagLinks tags={list} />
      </SidebarProvider>,
    );
  }

  it("has no accessibility problems", async () => {
    renderLinks(tags);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("links the most used tags, then the tags page for the rest", () => {
    const many = Array.from({ length: SIDEBAR_TAGS + 2 }, (_, index) =>
      tag(`tag-${String(index).padStart(2, "0")}`, index),
    );
    renderLinks(many);
    const links = within(screen.getByRole("navigation", { name: "Tags" }))
      .getAllByRole("link")
      .map((link) => link.getAttribute("aria-label") ?? link.textContent);
    expect(links[0]).toBe(
      `tag-${SIDEBAR_TAGS + 1} ${SIDEBAR_TAGS + 1} prompts`,
    );
    expect(links).toHaveLength(SIDEBAR_TAGS + 1);
    expect(links.at(-1)).toBe(`All ${SIDEBAR_TAGS + 2} tags`);
    expect(screen.getByRole("link", { name: "Manage tags" })).toHaveAttribute(
      "href",
      "/tags",
    );
  });

  it("highlights the tag whose page is open", () => {
    navigation.pathname = "/tags/mail";
    renderLinks(tags);
    expect(screen.getByRole("link", { name: "mail 1 prompt" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
