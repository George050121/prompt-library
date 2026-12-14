import { VIDEO_FRAME_ORIGINS, VIDEO_IMAGE_ORIGINS } from "./catalog/videos";
import { sentryOrigin } from "./monitoring";

// The security headers on every response, set in next.config.ts. Imported
// with relative paths, since next.config.ts loads it without the @/ alias.

export type SecurityHeader = { key: string; value: string };

export type SecurityHeaderOptions = {
  /** For `next dev`, whose debugging tools need eval. */
  dev: boolean;
  /** The Sentry DSN, if error monitoring is on, so the browser may reach it. */
  sentryDsn?: string;
};

/**
 * What the browser may load and where it may connect: this site, plus GitHub
 * profile pictures, the video players and thumbnails Discover shows from
 * YouTube and Bilibili (./catalog/videos.ts) and, if monitoring is on,
 * Sentry. Only those two video players may be framed.
 *
 * Inline scripts are allowed. Next.js puts each page's data in inline scripts,
 * and so does the theme script in the root layout. The usual way to allow only
 * those is a nonce made for each request, but partial prerendering builds the
 * pages' static shells once, ahead of time, so there's no request to make one
 * for. Scripts from other sites are still blocked, and so are plugins, other
 * sites framing the app, and forms posting elsewhere.
 */
export function contentSecurityPolicy({
  dev,
  sentryDsn,
}: SecurityHeaderOptions): string {
  const sentry = sentryOrigin(sentryDsn);
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      ...(dev ? ["'unsafe-eval'"] : []),
    ],
    // Inline styles: React's style props, and the ones Next.js adds.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": [
      "'self'",
      "blob:",
      "data:",
      "https://avatars.githubusercontent.com",
      ...VIDEO_IMAGE_ORIGINS,
    ],
    "font-src": ["'self'"],
    "frame-src": VIDEO_FRAME_ORIGINS,
    "connect-src": ["'self'", ...(sentry ? [sentry] : [])],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}

/** The headers, for every route: pages, API routes and static files. */
export function securityHeaders(
  options: SecurityHeaderOptions,
): SecurityHeader[] {
  return [
    {
      key: "Content-Security-Policy",
      value: contentSecurityPolicy(options),
    },
    // Use HTTPS for two years, Vercel's own default. Browsers only take this
    // from an HTTPS response, so it changes nothing on localhost.
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // For browsers too old for frame-ancestors.
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
    },
    // Windows this app opens can't reach back into it, and the reverse.
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
}
