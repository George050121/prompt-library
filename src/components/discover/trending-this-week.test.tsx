import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DiscoverItem } from "@/lib/catalog/discover";

import { TrendingThisWeek } from "./trending-this-week";

function entry(
  id: string,
  name: string,
  adds: number,
  stars: number,
  videoCount = 0,
) {
  return {
    id,
    name,
    description: "",
    license: "MIT",
    tags: [],
    source: { key: "mattpocock-skills", repo: "mattpocock/skills", stars },
    author: {
      name: "Matt Pocock",
      url: "https://github.com/mattpocock",
      avatarUrl: null,
    },
    addsThisWeek: adds,
    videoCount,
  } satisfies DiscoverItem;
}

describe("TrendingThisWeek", () => {
  it("lists the items in order, each with its adds this week and stars", () => {
    render(
      <TrendingThisWeek
        items={[entry("c1", "grill-me", 3, 12_345), entry("c2", "tdd", 1, 980)]}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Trending this week" }),
    ).toBeVisible();
    const list = screen.getByRole("list", { name: "Trending this week" });
    expect(list.tagName).toBe("OL");
    const [first, second] = within(list).getAllByRole("listitem");
    expect(
      within(first!).getByRole("link", { name: "grill-me" }),
    ).toHaveAttribute("href", "/discover/c1");
    expect(first).toHaveTextContent("Trending3 adds this week");
    expect(first).toHaveTextContent("Stars12.3K");
    expect(second).toHaveTextContent("Trending1 add this week");
    expect(first).not.toHaveTextContent("Video");
  });

  it("shows a play badge on an entry with videos", () => {
    render(
      <TrendingThisWeek items={[entry("c1", "grill-me", 3, 12_345, 1)]} />,
    );
    expect(
      within(
        screen.getByRole("list", { name: "Trending this week" }),
      ).getByRole("listitem"),
    ).toHaveTextContent("VideosVideo");
  });

  it("says when nothing's been added this week", () => {
    render(<TrendingThisWeek items={[]} />);

    expect(
      screen.getByText(/Nothing’s been added from Discover this week yet/),
    ).toBeVisible();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
