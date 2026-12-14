import { describe, expect, it } from "vitest";

import {
  type CatalogVideo,
  catalogVideo,
  embedUrl,
  formatStart,
  parseVideoUrl,
  readVideos,
  sameVideos,
  thumbnailUrl,
  VIDEO_FRAME_ORIGINS,
  VIDEO_IMAGE_ORIGINS,
  watchUrl,
} from "./videos";

const YT = "dQw4w9WgXcQ";
const BV = "BV1GJ411x7h7";
const COVER = "https://i0.hdslb.com/bfs/archive/cover.jpg";

const youtube: CatalogVideo = {
  site: "youtube",
  id: YT,
  title: "How to use grill-me",
  start: null,
  thumbnail: null,
};
const bilibili: CatalogVideo = {
  site: "bilibili",
  id: BV,
  title: "skill-creator 教程",
  start: 95,
  thumbnail: COVER,
};

describe("parseVideoUrl", () => {
  it.each([
    `https://www.youtube.com/watch?v=${YT}`,
    `https://youtube.com/watch?v=${YT}&list=PL123&index=2`,
    `https://m.youtube.com/watch?v=${YT}`,
    `https://youtu.be/${YT}`,
    `https://youtu.be/${YT}?si=share-tracking`,
    `https://www.youtube.com/shorts/${YT}`,
    `https://www.youtube.com/live/${YT}`,
    `https://www.youtube.com/embed/${YT}`,
    `https://www.youtube-nocookie.com/embed/${YT}`,
  ])("reads a YouTube video from %s", (url) => {
    expect(parseVideoUrl(url)).toEqual({
      site: "youtube",
      id: YT,
      start: null,
    });
  });

  it.each([
    ["90", 90],
    ["90s", 90],
    ["1m30s", 90],
    ["1m30", 90],
    ["2m", 120],
    ["1h2m3s", 3723],
    ["0", null],
  ])("reads YouTube's t=%s as %s seconds", (t, start) => {
    expect(parseVideoUrl(`https://youtu.be/${YT}?t=${t}`)).toEqual({
      site: "youtube",
      id: YT,
      start,
    });
  });

  it("reads an embed link's start", () => {
    expect(
      parseVideoUrl(`https://www.youtube.com/embed/${YT}?start=42`)?.start,
    ).toBe(42);
  });

  it.each([
    `https://www.bilibili.com/video/${BV}`,
    `https://www.bilibili.com/video/${BV}/`,
    `https://www.bilibili.com/video/${BV}/?spm_id_from=333.999&vd_source=abc`,
    `https://bilibili.com/video/${BV}?p=1`,
    `https://m.bilibili.com/video/${BV}`,
  ])("reads a Bilibili video from %s", (url) => {
    expect(parseVideoUrl(url)).toEqual({
      site: "bilibili",
      id: BV,
      start: null,
    });
  });

  it("reads Bilibili's t, in whole seconds", () => {
    expect(
      parseVideoUrl(`https://www.bilibili.com/video/${BV}?t=95`)?.start,
    ).toBe(95);
    expect(
      parseVideoUrl(`https://www.bilibili.com/video/${BV}?t=95.8`)?.start,
    ).toBe(95);
  });

  it.each([
    ["not a URL", "youtube.com/watch?v=" + YT],
    ["http", `http://www.youtube.com/watch?v=${YT}`],
    ["a look-alike host", `https://www.youtube.com.evil.example/watch?v=${YT}`],
    ["another site", `https://vimeo.com/123456`],
    ["a channel", "https://www.youtube.com/@mattpocockuk"],
    ["a playlist", "https://www.youtube.com/playlist?list=PL123"],
    ["no ID", "https://www.youtube.com/watch"],
    ["a short ID", "https://youtu.be/abc"],
    ["an ID with a slash after it", `https://youtu.be/${YT}/extra`],
    ["a bad time", `https://youtu.be/${YT}?t=soon`],
    ["a time past 12 hours", `https://youtu.be/${YT}?t=13h`],
    ["credentials", `https://user:pass@www.youtube.com/watch?v=${YT}`],
    ["an av number", "https://www.bilibili.com/video/av170001"],
    ["a BV ID with a 0", "https://www.bilibili.com/video/BV1GJ411x7h0"],
    ["a short link", "https://b23.tv/abcdef"],
    ["another part", `https://www.bilibili.com/video/${BV}?p=2`],
    ["a Bilibili space", "https://space.bilibili.com/12345"],
  ])("turns down %s", (_, url) => {
    expect(parseVideoUrl(url)).toBeNull();
  });
});

describe("catalogVideo", () => {
  it("keeps the site, ID, title and start from the URL", () => {
    expect(
      catalogVideo({
        title: "  How to use\n grill-me ",
        url: `https://youtu.be/${YT}?t=1m`,
      }),
    ).toEqual({ ...youtube, start: 60 });
  });

  it("takes start over the URL's t, and 0 as the beginning", () => {
    const url = `https://youtu.be/${YT}?t=1m`;
    expect(catalogVideo({ title: "a", url, start: 5 })?.start).toBe(5);
    expect(catalogVideo({ title: "a", url, start: 0 })?.start).toBeNull();
  });

  it("keeps a Bilibili cover on Bilibili's image hosts", () => {
    expect(
      catalogVideo({
        title: "skill-creator 教程",
        url: `https://www.bilibili.com/video/${BV}`,
        start: 95,
        thumbnail: COVER,
      }),
    ).toEqual(bilibili);
  });

  it.each([
    ["a URL it can't play", { url: "https://vimeo.com/1" }],
    ["an empty title", { title: "  " }],
    ["a title too long", { title: "x".repeat(201) }],
    ["a negative start", { start: -1 }],
    ["a fractional start", { start: 1.5 }],
    ["a start past 12 hours", { start: 12 * 3600 + 1 }],
    [
      "a thumbnail for YouTube",
      { thumbnail: "https://i.ytimg.com/vi/x/0.jpg" },
    ],
  ])("turns down %s", (_, change) => {
    expect(
      catalogVideo({ title: "a", url: `https://youtu.be/${YT}`, ...change }),
    ).toBeNull();
  });

  it.each([
    ["http", "http://i0.hdslb.com/bfs/archive/cover.jpg"],
    ["another host", "https://evil.example/cover.jpg"],
    ["a look-alike", "https://i0.hdslb.com.evil.example/cover.jpg"],
    ["no path", "https://i0.hdslb.com/"],
    ["a port", "https://i0.hdslb.com:8443/cover.jpg"],
  ])("turns down a Bilibili cover over %s", (_, thumbnail) => {
    expect(
      catalogVideo({
        title: "a",
        url: `https://www.bilibili.com/video/${BV}`,
        thumbnail,
      }),
    ).toBeNull();
  });
});

describe("readVideos", () => {
  it("reads the videos the sync saved", () => {
    expect(readVideos([youtube, bilibili])).toEqual([youtube, bilibili]);
  });

  it("reads whatever order Postgres keeps the keys in", () => {
    expect(
      readVideos([
        {
          thumbnail: null,
          start: null,
          title: youtube.title,
          id: YT,
          site: "youtube",
        },
      ]),
    ).toEqual([youtube]);
  });

  it.each([
    ["not a list", { site: "youtube" }],
    ["null", null],
    ["a string", "[]"],
  ])("reads %s as no videos", (_, value) => {
    expect(readVideos(value)).toEqual([]);
  });

  it.each([
    ["another site", { ...youtube, site: "vimeo" }],
    ["an ID that isn't the site's", { ...youtube, id: BV }],
    ["an ID with a path in it", { ...youtube, id: "../../evil" }],
    ["no title", { ...youtube, title: " " }],
    ["a start of 0", { ...youtube, start: 0 }],
    ["a start that isn't whole", { ...youtube, start: 1.5 }],
    ["a missing start", { ...youtube, start: undefined }],
    ["a thumbnail for YouTube", { ...youtube, thumbnail: COVER }],
    [
      "a thumbnail elsewhere",
      { ...bilibili, thumbnail: "https://evil.example/a.jpg" },
    ],
    ["not an object", "youtube"],
  ])("leaves out %s", (_, entry) => {
    expect(readVideos([entry, youtube])).toEqual([youtube]);
  });
});

describe("sameVideos", () => {
  it("compares every field, in order", () => {
    expect(
      sameVideos([youtube, bilibili], [{ ...youtube }, { ...bilibili }]),
    ).toBe(true);
    expect(sameVideos([youtube, bilibili], [bilibili, youtube])).toBe(false);
    expect(sameVideos([youtube], [{ ...youtube, start: 3 }])).toBe(false);
    expect(sameVideos([youtube], [])).toBe(false);
  });
});

describe("embedUrl", () => {
  it("plays YouTube from youtube-nocookie.com, at once, from its start", () => {
    expect(embedUrl(youtube)).toBe(
      `https://www.youtube-nocookie.com/embed/${YT}?autoplay=1&rel=0`,
    );
    expect(embedUrl({ ...youtube, start: 90 })).toBe(
      `https://www.youtube-nocookie.com/embed/${YT}?autoplay=1&rel=0&start=90`,
    );
  });

  it("plays Bilibili from its player, at once, from its start", () => {
    expect(embedUrl(bilibili)).toBe(
      `https://player.bilibili.com/player.html?bvid=${BV}&autoplay=1&t=95`,
    );
    expect(embedUrl({ ...bilibili, start: null })).toBe(
      `https://player.bilibili.com/player.html?bvid=${BV}&autoplay=1`,
    );
  });

  it("frames only hosts the security headers allow", () => {
    for (const video of [youtube, bilibili]) {
      expect(VIDEO_FRAME_ORIGINS).toContain(new URL(embedUrl(video)).origin);
    }
  });
});

describe("watchUrl", () => {
  it("links to the video on its site, from its start", () => {
    expect(watchUrl(youtube)).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(watchUrl({ ...youtube, start: 90 })).toBe(
      `https://www.youtube.com/watch?v=${YT}&t=90s`,
    );
    expect(watchUrl(bilibili)).toBe(
      `https://www.bilibili.com/video/${BV}?t=95`,
    );
    expect(watchUrl({ ...bilibili, start: null })).toBe(
      `https://www.bilibili.com/video/${BV}`,
    );
  });
});

describe("thumbnailUrl", () => {
  it("gives YouTube's from the ID, and Bilibili's cover if it has one", () => {
    expect(thumbnailUrl(youtube)).toBe(
      `https://i.ytimg.com/vi/${YT}/hqdefault.jpg`,
    );
    expect(thumbnailUrl(bilibili)).toBe(COVER);
    expect(thumbnailUrl({ ...bilibili, thumbnail: null })).toBeNull();
  });

  it("loads only from hosts the security headers allow", () => {
    for (const video of [youtube, bilibili]) {
      expect(VIDEO_IMAGE_ORIGINS).toContain(
        new URL(thumbnailUrl(video)!).origin,
      );
    }
  });
});

describe("formatStart", () => {
  it.each([
    [45, "0:45"],
    [725, "12:05"],
    [3723, "1:02:03"],
  ])("shows %s seconds as %s", (seconds, clock) => {
    expect(formatStart(seconds)).toBe(clock);
  });
});
