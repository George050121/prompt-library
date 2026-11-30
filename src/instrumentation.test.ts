// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";

import { register } from "./instrumentation";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("register", () => {
  it("starts without an API key, and says the AI features are off", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("ANTHROPIC_API_KEY", "");

    await expect(register()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(
        /^ANTHROPIC_API_KEY is not set, so the AI features are off\./,
      ),
    );
  });

  it("says nothing with a key", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");

    await register();
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns when the daily limit isn't a whole number", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("AI_DAILY_LIMIT", "lots");

    await register();
    expect(warn).toHaveBeenCalledWith(
      'AI_DAILY_LIMIT should be a whole number, such as 50, but it\'s "lots". Using 50.',
    );
  });
});
