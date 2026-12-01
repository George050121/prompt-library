import { afterEach, describe, expect, it, vi } from "vitest";

import { sentryOptions, sentryOrigin } from "./monitoring";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sentryOrigin", () => {
  it("is where the DSN sends errors", () => {
    expect(sentryOrigin("https://abc123@o42.ingest.us.sentry.io/7")).toBe(
      "https://o42.ingest.us.sentry.io",
    );
    expect(sentryOrigin("http://key@127.0.0.1:3198/1")).toBe(
      "http://127.0.0.1:3198",
    );
  });

  it("is undefined without a usable DSN", () => {
    expect(sentryOrigin(undefined)).toBeUndefined();
    expect(sentryOrigin("")).toBeUndefined();
    expect(sentryOrigin("not a url")).toBeUndefined();
    expect(sentryOrigin("javascript:alert(1)")).toBeUndefined();
  });
});

describe("sentryOptions", () => {
  it("sends errors only, with no cookies, user details or prompt text", () => {
    const options = sentryOptions("https://abc@o1.ingest.sentry.io/2");
    expect(options).toMatchObject({
      dsn: "https://abc@o1.ingest.sentry.io/2",
      tracesSampleRate: 0,
    });
    expect(options.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ["user-agent"] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
      databaseQueryData: false,
      genAI: { inputs: false, outputs: false },
    });
  });

  it("names the Vercel environment and the commit", () => {
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "preview");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA", "abc1234");
    expect(sentryOptions("https://abc@o1.ingest.sentry.io/2")).toMatchObject({
      environment: "preview",
      release: "abc1234",
    });
  });

  it("falls back to NODE_ENV off Vercel", () => {
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", "");
    vi.stubEnv("NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA", "");
    expect(sentryOptions("https://abc@o1.ingest.sentry.io/2")).toMatchObject({
      environment: "test",
      release: undefined,
    });
  });
});
