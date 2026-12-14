import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DiscoverParams } from "@/lib/catalog/discover-params";

import { DiscoverFilters } from "./discover-filters";

const push = vi.fn();
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push }),
}));

const tags = ["coding", "planning", "testing"];
const sources = [
  { key: "anthropic-skills", repo: "anthropics/skills" },
  { key: "mattpocock-skills", repo: "mattpocock/skills" },
];

function renderFilters(params: DiscoverParams = {}) {
  return render(
    <DiscoverFilters params={params} tags={tags} sources={sources} />,
  );
}

const searchBox = () =>
  screen.getByRole("searchbox", { name: "Search Discover" });
const workflow = () => screen.getByRole("combobox", { name: "Workflow" });
const source = () => screen.getByRole("combobox", { name: "Source" });
const sort = () => screen.getByRole("combobox", { name: "Sort" });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DiscoverFilters", () => {
  it("offers every workflow and source, and shows what's chosen", () => {
    renderFilters({
      search: "review",
      tag: "planning",
      source: "mattpocock-skills",
    });

    expect(searchBox()).toHaveValue("review");
    expect(workflow()).toHaveValue("planning");
    expect(source()).toHaveValue("mattpocock-skills");
    expect(
      Array.from(workflow().querySelectorAll("option"), (o) => o.textContent),
    ).toEqual(["All workflows", "coding", "planning", "testing"]);
    expect(
      Array.from(source().querySelectorAll("option"), (o) => o.textContent),
    ).toEqual(["All sources", "anthropics/skills", "mattpocock/skills"]);
  });

  it("is a plain form before its code loads", () => {
    renderFilters();
    const form = screen.getByRole("search", { name: "Discover" });
    expect(form).toHaveAttribute("action", "/discover");
    expect(searchBox()).toHaveAttribute("name", "q");
    expect(workflow()).toHaveAttribute("name", "tag");
    expect(source()).toHaveAttribute("name", "source");
    expect(sort()).toHaveAttribute("name", "sort");
  });

  it("sorts trending first unless another sort is chosen", () => {
    renderFilters();
    expect(sort()).toHaveValue("trending");
    expect(
      Array.from(sort().querySelectorAll("option"), (o) => o.textContent),
    ).toEqual(["Trending", "Most stars", "Newest"]);
  });

  it("sorts, keeping the search and filters", async () => {
    const user = userEvent.setup();
    const { rerender } = renderFilters({ search: "tests", tag: "testing" });

    await user.selectOptions(sort(), "newest");
    expect(push).toHaveBeenLastCalledWith(
      "/discover?q=tests&tag=testing&sort=newest",
      { scroll: false },
    );

    rerender(
      <DiscoverFilters
        params={{ search: "tests", tag: "testing", sort: "newest" }}
        tags={tags}
        sources={sources}
      />,
    );
    expect(sort()).toHaveValue("newest");
    // Trending is the default, so it leaves the URL.
    await user.selectOptions(sort(), "trending");
    expect(push).toHaveBeenLastCalledWith("/discover?q=tests&tag=testing", {
      scroll: false,
    });
  });

  it("filters by workflow and by source, keeping the rest", async () => {
    const user = userEvent.setup();
    const { rerender } = renderFilters({ search: "tests" });

    await user.selectOptions(workflow(), "testing");
    expect(push).toHaveBeenLastCalledWith("/discover?q=tests&tag=testing", {
      scroll: false,
    });

    rerender(
      <DiscoverFilters
        params={{ search: "tests", tag: "testing" }}
        tags={tags}
        sources={sources}
      />,
    );
    await user.selectOptions(source(), "anthropic-skills");
    expect(push).toHaveBeenLastCalledWith(
      "/discover?q=tests&tag=testing&source=anthropic-skills",
      { scroll: false },
    );

    rerender(
      <DiscoverFilters
        params={{ search: "tests", tag: "testing", source: "anthropic-skills" }}
        tags={tags}
        sources={sources}
      />,
    );
    await user.selectOptions(workflow(), "");
    expect(push).toHaveBeenLastCalledWith(
      "/discover?q=tests&source=anthropic-skills",
      { scroll: false },
    );
  });

  it("searches once typing pauses", async () => {
    const user = userEvent.setup();
    renderFilters({ tag: "coding" });

    await user.type(searchBox(), "red green");
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/discover?q=red+green&tag=coding", {
        scroll: false,
      }),
    );
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("searches at once with Enter", async () => {
    const user = userEvent.setup();
    renderFilters();

    await user.type(searchBox(), "pdf{Enter}");
    expect(push).toHaveBeenCalledWith("/discover?q=pdf", { scroll: false });
  });

  it("clears the search and filters, and keeps focus in the form", async () => {
    const user = userEvent.setup();
    renderFilters({ search: "pdf", tag: "coding" });

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(push).toHaveBeenLastCalledWith("/discover", { scroll: false });
    expect(searchBox()).toHaveValue("");
    expect(searchBox()).toHaveFocus();
  });

  it("keeps the sort when clearing", async () => {
    const user = userEvent.setup();
    renderFilters({ tag: "coding", sort: "stars" });

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(push).toHaveBeenLastCalledWith("/discover?sort=stars", {
      scroll: false,
    });
  });

  it("has no Clear when nothing is chosen", () => {
    renderFilters();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    // A sort isn't a filter.
    renderFilters({ sort: "newest" });
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("keeps a tag the URL names that Discover no longer has", () => {
    renderFilters({ tag: "retired" });
    expect(workflow()).toHaveValue("retired");
  });
});
