"use client";

import { ExternalLink, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  type CatalogVideo,
  embedUrl,
  formatStart,
  thumbnailUrl,
  VIDEO_SITES,
  watchUrl,
} from "@/lib/catalog/videos";
import { cn } from "@/lib/utils";

/**
 * The videos on a Discover item's page (PRO-60): the first in a player, and
 * when there are more, a list to pick from. Until someone clicks play, only
 * the thumbnails load from YouTube or Bilibili, without a Referer; then the
 * player is framed and starts. Picking a video from the list plays it.
 */
export function VideoPlayer({ videos }: { videos: CatalogVideo[] }) {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  // Set when the play button, which the player replaces, had focus.
  const focusFrame = useRef(false);

  useEffect(() => {
    if (playing && focusFrame.current) {
      focusFrame.current = false;
      frame.current?.focus();
    }
  }, [playing, current]);

  const video = videos[current];
  if (!video) return null;
  const site = VIDEO_SITES[video.site].name;

  function play(index: number, { focus = false } = {}) {
    focusFrame.current = focus;
    setCurrent(index);
    setPlaying(true);
  }

  return (
    <section aria-labelledby="skill-videos" className="space-y-3">
      <h2 id="skill-videos" className="font-medium">
        {videos.length === 1 ? "Video" : "Videos"}
      </h2>
      <figure className="space-y-2">
        <div className="relative aspect-video overflow-hidden rounded-xl border bg-muted">
          {playing ? (
            <iframe
              // A new frame for each video, so the last one stops.
              key={`${video.site}:${video.id}`}
              ref={frame}
              src={embedUrl(video)}
              title={video.title}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              // YouTube won't play an embed that doesn't say which site it's on.
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 size-full border-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => play(current, { focus: true })}
              aria-label={`Play “${video.title}” from ${site}`}
              className="group/play absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <Thumbnail
                key={`${video.site}:${video.id}`}
                video={video}
                className="absolute inset-0 size-full"
              />
              <span
                aria-hidden
                className="absolute inset-0 bg-black/10 transition-colors group-hover/play:bg-black/25"
              />
              <span
                aria-hidden
                className="relative flex size-14 items-center justify-center rounded-full bg-black/75 text-white shadow-md transition-transform group-hover/play:scale-105"
              >
                <Play className="size-6 translate-x-0.5" fill="currentColor" />
              </span>
            </button>
          )}
        </div>
        <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
          <span className="min-w-0 font-medium break-words">{video.title}</span>
          <a
            href={watchUrl(video)}
            className="inline-flex shrink-0 items-center gap-1 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            Watch on {site}
          </a>
        </figcaption>
      </figure>

      {videos.length > 1 ? (
        <ul aria-label="Pick a video" className="grid gap-2 sm:grid-cols-2">
          {videos.map((entry, index) => (
            <li key={`${entry.site}:${entry.id}:${index}`}>
              <button
                type="button"
                onClick={() => play(index)}
                aria-current={index === current ? "true" : undefined}
                className="flex w-full items-center gap-3 rounded-lg border p-2 text-left text-sm transition-colors outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=true]:border-foreground/30 aria-[current=true]:bg-muted"
              >
                <span className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-md bg-muted">
                  <Thumbnail
                    video={entry}
                    className="absolute inset-0 size-full"
                  />
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-2 font-medium break-words">
                    {entry.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {VIDEO_SITES[entry.site].name}
                    {entry.start ? `, from ${formatStart(entry.start)}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * A video's thumbnail, straight from its site without a Referer, or its
 * site's name when it has none or it doesn't load. Decorative: what it's a
 * thumbnail of is said next to it.
 */
function Thumbnail({
  video,
  className,
}: {
  video: CatalogVideo;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = thumbnailUrl(video);
  if (!src || failed) {
    return (
      <span
        aria-hidden
        className={cn(
          "flex items-center justify-center bg-muted p-2 text-center text-xs text-muted-foreground",
          className,
        )}
      >
        {VIDEO_SITES[video.site].name}
      </span>
    );
  }
  return (
    // A plain <img>: next/image would fetch it through this server, and
    // Bilibili's images turn away requests that say which site they're on.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn("object-cover", className)}
    />
  );
}
