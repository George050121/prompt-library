import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { CatalogVideo } from "@/lib/catalog/videos";

import { VideoPlayer } from "./video-player";

const youtube: CatalogVideo = {
  site: "youtube",
  id: "dQw4w9WgXcQ",
  title: "How to use grill-me",
  start: 90,
  thumbnail: null,
};
const bilibili: CatalogVideo = {
  site: "bilibili",
  id: "BV1GJ411x7h7",
  title: "grill-me 教程",
  start: null,
  thumbnail: "https://i0.hdslb.com/bfs/archive/cover.jpg",
};
const noCover: CatalogVideo = {
  ...bilibili,
  id: "BV1xx411c7mD",
  thumbnail: null,
};

const frame = () => document.querySelector("iframe");

describe("VideoPlayer", () => {
  it("shows the first video's thumbnail and loads nothing else until play", () => {
    render(<VideoPlayer videos={[youtube]} />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Video" }),
    ).toBeVisible();
    expect(frame()).toBeNull();
    const thumbnail = document.querySelector("img")!;
    expect(thumbnail).toHaveAttribute(
      "src",
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
    // Decorative, lazy, and it doesn't tell YouTube which page showed it.
    expect(thumbnail).toHaveAttribute("alt", "");
    expect(thumbnail).toHaveAttribute("loading", "lazy");
    expect(thumbnail).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(
      screen.getByRole("button", {
        name: "Play “How to use grill-me” from YouTube",
      }),
    ).toBeVisible();
    // With one video, there's nothing to pick from.
    expect(screen.queryByRole("list", { name: "Pick a video" })).toBeNull();
  });

  it("plays from youtube-nocookie.com once clicked, and moves focus to it", async () => {
    const user = userEvent.setup();
    render(<VideoPlayer videos={[youtube]} />);

    await user.click(
      screen.getByRole("button", { name: /^Play “How to use grill-me”/ }),
    );

    const player = frame()!;
    expect(player).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&start=90",
    );
    expect(player).toHaveAttribute("title", "How to use grill-me");
    expect(player).toHaveAttribute("allowfullscreen");
    expect(player.getAttribute("allow")).toContain("autoplay");
    expect(player).toHaveAttribute(
      "referrerpolicy",
      "strict-origin-when-cross-origin",
    );
    expect(player).toHaveFocus();
    expect(screen.queryByRole("button", { name: /^Play/ })).toBeNull();
  });

  it("plays Bilibili from its player", async () => {
    const user = userEvent.setup();
    render(<VideoPlayer videos={[bilibili]} />);
    expect(document.querySelector("img")).toHaveAttribute(
      "src",
      bilibili.thumbnail,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Play “grill-me 教程” from Bilibili",
      }),
    );

    expect(frame()).toHaveAttribute(
      "src",
      "https://player.bilibili.com/player.html?bvid=BV1GJ411x7h7&autoplay=1",
    );
  });

  it("links to the video on its site, from its start", () => {
    render(<VideoPlayer videos={[youtube]} />);
    expect(
      screen.getByRole("link", { name: "Watch on YouTube" }),
    ).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s",
    );
  });

  it("lists every video when there are more, and plays the one picked", async () => {
    const user = userEvent.setup();
    render(<VideoPlayer videos={[youtube, bilibili]} />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Videos" }),
    ).toBeVisible();
    const list = screen.getByRole("list", { name: "Pick a video" });
    const entries = within(list).getAllByRole("button");
    expect(entries.map((entry) => entry.textContent)).toEqual([
      "How to use grill-meYouTube, from 1:30",
      "grill-me 教程Bilibili",
    ]);
    expect(entries[0]).toHaveAttribute("aria-current", "true");
    expect(entries[1]).not.toHaveAttribute("aria-current");
    expect(frame()).toBeNull();

    await user.click(entries[1]!);

    expect(frame()).toHaveAttribute(
      "src",
      "https://player.bilibili.com/player.html?bvid=BV1GJ411x7h7&autoplay=1",
    );
    expect(
      screen.getByRole("link", { name: "Watch on Bilibili" }),
    ).toBeVisible();
    expect(entries[1]).toHaveAttribute("aria-current", "true");
    expect(entries[0]).not.toHaveAttribute("aria-current");
    // Focus stays on the list, which is still there.
    expect(entries[1]).toHaveFocus();

    await user.click(entries[0]!);
    expect(frame()).toHaveAttribute(
      "src",
      expect.stringContaining("youtube-nocookie.com/embed/dQw4w9WgXcQ"),
    );
  });

  it("shows the site's name when a video has no thumbnail, or it doesn't load", () => {
    render(<VideoPlayer videos={[noCover, youtube]} />);
    const player = screen.getByRole("button", { name: /^Play/ });
    expect(within(player).queryByRole("img")).toBeNull();
    expect(player).toHaveTextContent("Bilibili");

    const list = screen.getByRole("list", { name: "Pick a video" });
    const thumbnail = list.querySelector("img")!;
    fireEvent.error(thumbnail);
    expect(list.querySelector("img")).toBeNull();
  });

  it("shows nothing without videos", () => {
    const { container } = render(<VideoPlayer videos={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
