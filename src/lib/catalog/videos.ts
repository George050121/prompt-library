// Videos on Discover (PRO-60): a catalog item can list videos from YouTube
// or Bilibili that show how to use it, picked by hand in ./sources.ts. The
// sync saves them with the item; its page plays them.
//
// A video loads only when someone clicks its thumbnail, so pages stay fast
// and neither site sees a visit until then, apart from the thumbnail images.
// Those load without a Referer, so the sites can't tell which page showed
// them. YouTube plays from youtube-nocookie.com.
//
// No imports: the security headers (../security-headers.ts) use the hosts
// below, and next.config.ts loads those without the @/ alias. The player
// runs in the browser too.

export type VideoSite = "youtube" | "bilibili";

/** One video, as the sync saves it and the page plays it. */
export type CatalogVideo = {
  site: VideoSite;
  /** YouTube's 11-character ID, or Bilibili's BV ID. */
  id: string;
  title: string;
  /** Where it starts playing, in whole seconds, or null for the beginning. */
  start: number | null;
  /**
   * Bilibili's cover image, which has no fixed address, or null. YouTube's
   * comes from the ID.
   */
  thumbnail: string | null;
};

/** A video as ./sources.ts lists it. */
export type CatalogVideoConfig = {
  title: string;
  /**
   * Its page on YouTube (youtube.com/watch?v=…, youtu.be/…) or Bilibili
   * (bilibili.com/video/BV…). A `t` in it sets where it starts.
   */
  url: string;
  /** Where it starts, in seconds, instead of the URL's `t`. */
  start?: number;
  /**
   * Bilibili only: its cover image on i0, i1 or i2.hdslb.com, as Bilibili's
   * API gives it (`pic`), with https. Without one, the page shows its title
   * in place of a thumbnail.
   */
  thumbnail?: string;
};

export const VIDEO_SITES: Record<
  VideoSite,
  {
    /** As people know it: "YouTube". */
    name: string;
    /** Where its player is framed from. */
    frameOrigin: string;
    /** Where its thumbnails load from. */
    imageOrigins: string[];
  }
> = {
  youtube: {
    name: "YouTube",
    frameOrigin: "https://www.youtube-nocookie.com",
    imageOrigins: ["https://i.ytimg.com"],
  },
  bilibili: {
    name: "Bilibili",
    frameOrigin: "https://player.bilibili.com",
    imageOrigins: [
      "https://i0.hdslb.com",
      "https://i1.hdslb.com",
      "https://i2.hdslb.com",
    ],
  },
};

const SITES = Object.keys(VIDEO_SITES) as VideoSite[];

/** Every host a video's player is framed from, for the security headers. */
export const VIDEO_FRAME_ORIGINS = SITES.map(
  (site) => VIDEO_SITES[site].frameOrigin,
);

/** Every host a video's thumbnail loads from, for the security headers. */
export const VIDEO_IMAGE_ORIGINS = SITES.flatMap(
  (site) => VIDEO_SITES[site].imageOrigins,
);

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
// "BV1" and nine more in Bilibili's base 58, which leaves out 0, I, O and l.
const BILIBILI_ID = /^BV1[1-9A-HJ-NP-Za-km-z]{9}$/;

const YOUTUBE_HOSTS = new Set([
  "www.youtube.com",
  "youtube.com",
  "m.youtube.com",
  "www.youtube-nocookie.com",
]);
const BILIBILI_HOSTS = new Set([
  "www.bilibili.com",
  "bilibili.com",
  "m.bilibili.com",
]);

// Long enough for any real title; stops a runaway one filling the page.
const MAX_TITLE = 200;
// Twelve hours, longer than any video worth listing.
const MAX_START = 12 * 60 * 60;

/**
 * The site, ID and start time in a video's URL, or null when it isn't a
 * single video on YouTube or Bilibili, or isn't https.
 */
export function parseVideoUrl(
  url: string,
): { site: VideoSite; id: string; start: number | null } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    return null;
  const parts = parsed.pathname.split("/").filter(Boolean);
  const t = parsed.searchParams.get("t");

  if (YOUTUBE_HOSTS.has(parsed.hostname) || parsed.hostname === "youtu.be") {
    const id =
      parsed.hostname === "youtu.be"
        ? parts.length === 1
          ? parts[0]
          : undefined
        : parts.length === 1 && parts[0] === "watch"
          ? (parsed.searchParams.get("v") ?? undefined)
          : parts.length === 2 &&
              ["embed", "shorts", "live"].includes(parts[0]!)
            ? parts[1]
            : undefined;
    if (!id || !YOUTUBE_ID.test(id)) return null;
    // Embed links say `start`; watch and share links say `t`.
    const start = parsed.searchParams.get("start") ?? t;
    const seconds = start === null ? null : youtubeSeconds(start);
    if (seconds === undefined) return null;
    return { site: "youtube", id, start: seconds };
  }

  if (BILIBILI_HOSTS.has(parsed.hostname)) {
    const id = parts.length === 2 && parts[0] === "video" ? parts[1] : null;
    if (!id || !BILIBILI_ID.test(id)) return null;
    // Only the first part of a video with several plays, so a link to
    // another part is turned down rather than played wrong.
    const p = parsed.searchParams.get("p");
    if (p !== null && p !== "1") return null;
    const seconds = t === null ? null : bilibiliSeconds(t);
    if (seconds === undefined) return null;
    return { site: "bilibili", id, start: seconds };
  }

  return null;
}

/** "90", "90s", "1m30s" or "1h2m3s" in seconds; undefined if not a time. */
function youtubeSeconds(value: string): number | null | undefined {
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value);
  if (!match || value === "") return undefined;
  const [, h = "0", m = "0", s = "0"] = match;
  return startTime(Number(h) * 3600 + Number(m) * 60 + Number(s));
}

/** "90" or "90.5" in whole seconds; undefined if not a time. */
function bilibiliSeconds(value: string): number | null | undefined {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return undefined;
  return startTime(Math.floor(Number(value)));
}

/** A start time as saved: null for the beginning, undefined if too late. */
function startTime(seconds: number): number | null | undefined {
  if (!Number.isSafeInteger(seconds) || seconds > MAX_START) return undefined;
  return seconds === 0 ? null : seconds;
}

/** Whether a thumbnail's address is one the site serves its images from. */
function isThumbnail(site: VideoSite, url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    !parsed.username &&
    !parsed.password &&
    !parsed.port &&
    parsed.pathname.length > 1 &&
    VIDEO_SITES[site].imageOrigins.includes(parsed.origin)
  );
}

/**
 * A video from ./sources.ts as the sync saves it, or null when its URL, title,
 * start or thumbnail isn't one this can play. The catalog's tests check
 * every video there, so this only turns down a typo that slips past them.
 */
export function catalogVideo(config: CatalogVideoConfig): CatalogVideo | null {
  const parsed = parseVideoUrl(config.url);
  const title = config.title.replace(/\s+/g, " ").trim();
  if (!parsed || !title || [...title].length > MAX_TITLE) return null;
  let start = parsed.start;
  if (config.start !== undefined) {
    if (!Number.isInteger(config.start) || config.start < 0) return null;
    const seconds = startTime(config.start);
    if (seconds === undefined) return null;
    start = seconds;
  }
  let thumbnail: string | null = null;
  if (config.thumbnail !== undefined) {
    if (
      parsed.site !== "bilibili" ||
      !isThumbnail("bilibili", config.thumbnail)
    )
      return null;
    thumbnail = config.thumbnail;
  }
  return { site: parsed.site, id: parsed.id, title, start, thumbnail };
}

/**
 * The videos saved with an item, from the database's JSON. Anything that
 * isn't a video this can play is left out, so a bad row can't put an
 * unexpected address in the page.
 */
export function readVideos(value: unknown): CatalogVideo[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): CatalogVideo[] => {
    if (typeof entry !== "object" || entry === null) return [];
    const { site, id, title, start, thumbnail } = entry as Record<
      string,
      unknown
    >;
    if (site !== "youtube" && site !== "bilibili") return [];
    if (typeof id !== "string") return [];
    if (!(site === "youtube" ? YOUTUBE_ID : BILIBILI_ID).test(id)) return [];
    if (typeof title !== "string" || !title.trim()) return [];
    if (
      start !== null &&
      !(
        typeof start === "number" &&
        Number.isSafeInteger(start) &&
        start > 0 &&
        start <= MAX_START
      )
    )
      return [];
    if (
      thumbnail !== null &&
      !(
        site === "bilibili" &&
        typeof thumbnail === "string" &&
        isThumbnail(site, thumbnail)
      )
    )
      return [];
    return [{ site, id, title, start, thumbnail }];
  });
}

/** Whether two lists hold the same videos in the same order. */
export function sameVideos(a: CatalogVideo[], b: CatalogVideo[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (video, index) =>
        video.site === b[index]!.site &&
        video.id === b[index]!.id &&
        video.title === b[index]!.title &&
        video.start === b[index]!.start &&
        video.thumbnail === b[index]!.thumbnail,
    )
  );
}

/**
 * The player to frame once someone clicks play: it starts playing at once,
 * from the video's start time.
 */
export function embedUrl(video: CatalogVideo): string {
  if (video.site === "youtube") {
    const params = new URLSearchParams({ autoplay: "1", rel: "0" });
    if (video.start) params.set("start", String(video.start));
    return `${VIDEO_SITES.youtube.frameOrigin}/embed/${video.id}?${params}`;
  }
  const params = new URLSearchParams({ bvid: video.id, autoplay: "1" });
  if (video.start) params.set("t", String(video.start));
  return `${VIDEO_SITES.bilibili.frameOrigin}/player.html?${params}`;
}

/** The video's page on its site, from its start time. */
export function watchUrl(video: CatalogVideo): string {
  if (video.site === "youtube") {
    const params = new URLSearchParams({ v: video.id });
    if (video.start) params.set("t", `${video.start}s`);
    return `https://www.youtube.com/watch?${params}`;
  }
  return `https://www.bilibili.com/video/${video.id}${video.start ? `?t=${video.start}` : ""}`;
}

/** A start time as a clock: "0:45", "12:05", "1:02:03". */
export function formatStart(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** The video's thumbnail, or null when it has none. */
export function thumbnailUrl(video: CatalogVideo): string | null {
  if (video.site === "youtube")
    return `${VIDEO_SITES.youtube.imageOrigins[0]}/vi/${video.id}/hqdefault.jpg`;
  return video.thumbnail;
}
