import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SEARCH_DELAY_MS, SearchBox } from "./search-box";

const nav = vi.hoisted(() => ({
  pathname: "/",
  search: "",
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

/** Puts the app at a URL, for both the hooks and window.location. */
function at(url: string) {
  const parsed = new URL(url, window.location.origin);
  nav.pathname = parsed.pathname;
  nav.search = parsed.search;
  window.history.replaceState(null, "", url);
}

const pause = () =>
  new Promise((resolve) => setTimeout(resolve, SEARCH_DELAY_MS + 100));

beforeEach(() => {
  nav.push.mockClear();
  nav.replace.mockClear();
  at("/");
});

function renderBox() {
  const user = userEvent.setup();
  const view = render(<SearchBox />);
  const box = screen.getByRole("searchbox", { name: "Search prompts" });
  return { user, box, rerender: () => view.rerender(<SearchBox />) };
}

describe("SearchBox", () => {
  it("searches once typing pauses, keeping the filters and view, from page 1", async () => {
    at("/?folder=work&page=3&view=list");
    const { user, box } = renderBox();
    expect(screen.getByRole("search")).toContainElement(box);

    await user.type(box, "email");
    expect(nav.push).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith("/?q=email&folder=work&view=list", {
        scroll: false,
      }),
    );
    expect(nav.push).toHaveBeenCalledOnce();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("changes a search in place, and searches at once with Enter", async () => {
    at("/?q=email&tag=t1");
    const { user, box } = renderBox();
    expect(box).toHaveValue("email");

    await user.clear(box);
    await user.type(box, "  meeting   notes {Enter}");
    expect(nav.replace).toHaveBeenCalledWith("/?q=meeting+notes&tag=t1", {
      scroll: false,
    });
    await pause();
    expect(nav.replace).toHaveBeenCalledOnce();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("opens the library from another page", async () => {
    at("/folders/f1?view=list");
    const { user, box } = renderBox();
    expect(box).toHaveValue("");

    await user.type(box, "notes{Enter}");
    expect(nav.push).toHaveBeenCalledWith("/?q=notes", undefined);
  });

  it("searches a workspace from its page, keeping its filters", async () => {
    at("/workspaces/w1?folder=none");
    const { user, box } = renderBox();
    await user.type(box, "brief{Enter}");
    expect(nav.push).toHaveBeenCalledWith(
      "/workspaces/w1?q=brief&folder=none",
      { scroll: false },
    );
  });

  it("opens All prompts from a workspace's other pages", async () => {
    at("/workspaces/w1/trash");
    const { user, box } = renderBox();
    await user.type(box, "brief{Enter}");
    expect(nav.push).toHaveBeenCalledWith("/?q=brief", undefined);
  });

  it("doesn't search again for the same words", async () => {
    at("/?q=email");
    const { user, box } = renderBox();
    await user.type(box, " {Enter}");
    await pause();
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("clears the search with its button, keeping the filters and focus", async () => {
    at("/?q=email&favorites=1");
    const { user, box } = renderBox();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
    expect(nav.replace).toHaveBeenCalledWith("/?favorites=1", {
      scroll: false,
    });
    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument();
  });

  it("clears with Escape, then leaves the box with another", async () => {
    at("/?q=email");
    const { user, box } = renderBox();
    await user.click(box);
    await user.keyboard("{Escape}");
    expect(box).toHaveValue("");
    expect(nav.replace).toHaveBeenCalledWith("/", { scroll: false });
    await user.keyboard("{Escape}");
    expect(box).not.toHaveFocus();
  });

  it("shows a search the URL gets another way, but keeps typing that's on its way", async () => {
    const { user, box, rerender } = renderBox();
    await user.type(box, "abc");
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith("/?q=abc", {
        scroll: false,
      }),
    );

    // More typed before the URL has the search.
    await user.type(box, "d");
    at("/?q=abc");
    rerender();
    expect(box).toHaveValue("abcd");

    // A link or Back.
    at("/?q=seo");
    rerender();
    expect(box).toHaveValue("seo");
    at("/folders/f1");
    rerender();
    expect(box).toHaveValue("");
  });
});
