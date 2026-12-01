import { describe, expect, it } from "vitest";

import { contentSecurityPolicy, securityHeaders } from "./security-headers";

/** The policy as directive name → sources. */
function directives(policy: string): Record<string, string[]> {
  return Object.fromEntries(
    policy.split("; ").map((directive) => {
      const [name, ...sources] = directive.split(" ");
      return [name, sources];
    }),
  );
}

describe("contentSecurityPolicy", () => {
  it("keeps everything to this site, plus GitHub profile pictures", () => {
    expect(directives(contentSecurityPolicy({ dev: false }))).toEqual({
      "default-src": ["'self'"],
      "script-src": ["'self'", "'unsafe-inline'"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "img-src": [
        "'self'",
        "blob:",
        "data:",
        "https://avatars.githubusercontent.com",
      ],
      "font-src": ["'self'"],
      "connect-src": ["'self'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
      "form-action": ["'self'"],
      "frame-ancestors": ["'none'"],
    });
  });

  it("allows eval only in development", () => {
    expect(
      directives(contentSecurityPolicy({ dev: true }))["script-src"],
    ).toEqual(["'self'", "'unsafe-inline'", "'unsafe-eval'"]);
  });

  it("lets the browser send errors to Sentry when monitoring is on", () => {
    const policy = contentSecurityPolicy({
      dev: false,
      sentryDsn: "https://abc123@o42.ingest.us.sentry.io/7",
    });
    expect(directives(policy)["connect-src"]).toEqual([
      "'self'",
      "https://o42.ingest.us.sentry.io",
    ]);
  });

  it("ignores a DSN that isn't a URL", () => {
    const policy = contentSecurityPolicy({ dev: false, sentryDsn: "nope" });
    expect(directives(policy)["connect-src"]).toEqual(["'self'"]);
  });
});

describe("securityHeaders", () => {
  it("sends the policy and the other security headers", () => {
    const headers = Object.fromEntries(
      securityHeaders({ dev: false }).map(({ key, value }) => [key, value]),
    );
    expect(headers).toEqual({
      "Content-Security-Policy": contentSecurityPolicy({ dev: false }),
      "Strict-Transport-Security": "max-age=63072000",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), browsing-topics=()",
      "Cross-Origin-Opener-Policy": "same-origin",
    });
  });
});
