import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { CatalogListItem } from "@/lib/catalog/discover";

import { CatalogCard } from "./catalog-card";
import { formatStars } from "./catalog-meta";

const item: CatalogListItem = {
  id: "c1",
  name: "grill-me",
  description: "Interview me about a plan.",
  license: "MIT",
  tags: ["coding", "planning"],
  source: {
    key: "mattpocock-skills",
    repo: "mattpocock/skills",
    stars: 12_345,
  },
  author: {
    name: "Matt Pocock",
    url: "https://github.com/mattpocock",
    avatarUrl: null,
  },
  videoCount: 0,
};

describe("CatalogCard", () => {
  it("shows the title, description, author, source, stars and license", () => {
    render(<CatalogCard item={item} params={{}} />);

    expect(screen.getByRole("heading", { name: "grill-me" })).toBeVisible();
    expect(screen.getByRole("link", { name: "grill-me" })).toHaveAttribute(
      "href",
      "/discover/c1",
    );
    expect(screen.getByText("Interview me about a plan.")).toBeVisible();
    const details = screen.getByText("Author").closest("dl")!;
    expect(details).toHaveTextContent(/^Author.*Matt Pocock/);
    expect(details).toHaveTextContent("Sourcemattpocock/skills");
    expect(details).toHaveTextContent("Stars12.3K");
    expect(details).toHaveTextContent("LicenseMIT");
  });

  it("links its workflow tags to Discover filtered by them", () => {
    render(<CatalogCard item={item} params={{ search: "plan" }} />);

    const tags = screen.getByRole("list", { name: "Workflow tags" });
    expect(
      within(tags)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["coding", "/discover?q=plan&tag=coding"],
      ["planning", "/discover?q=plan&tag=planning"],
    ]);
  });

  it("says when there's no description or confirmed license", () => {
    render(
      <CatalogCard
        item={{ ...item, description: "", license: null, tags: [] }}
        params={{}}
      />,
    );

    expect(screen.getByText("No description.")).toBeVisible();
    expect(screen.getByText("License not confirmed")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Workflow tags" })).toBeNull();
  });

  it("shows its adds this week, if it has any", () => {
    const { rerender } = render(
      <CatalogCard item={{ ...item, addsThisWeek: 3 }} params={{}} />,
    );
    expect(screen.getByText("Author").closest("dl")).toHaveTextContent(
      "Trending3 adds this week",
    );

    rerender(<CatalogCard item={{ ...item, addsThisWeek: 0 }} params={{}} />);
    expect(screen.queryByText(/this week/)).toBeNull();
  });

  it("shows a play badge when it has videos", () => {
    const { rerender } = render(
      <CatalogCard item={{ ...item, videoCount: 1 }} params={{}} />,
    );
    const details = screen.getByText("Author").closest("dl")!;
    expect(details).toHaveTextContent("VideosVideo");

    rerender(<CatalogCard item={{ ...item, videoCount: 2 }} params={{}} />);
    expect(details).toHaveTextContent("Videos2 videos");

    rerender(<CatalogCard item={{ ...item, videoCount: 0 }} params={{}} />);
    expect(screen.queryByText("Videos")).toBeNull();
  });
});

describe("formatStars", () => {
  it("is short", () => {
    expect(formatStars(980)).toBe("980");
    expect(formatStars(1234)).toBe("1.2K");
    expect(formatStars(34_000)).toBe("34K");
  });
});
