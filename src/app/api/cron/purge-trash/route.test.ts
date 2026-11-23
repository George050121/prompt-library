// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { purgeExpiredTrash } from "@/lib/prompts/service";

import { GET } from "./route";

vi.mock("@/lib/prompts/service", () => ({ purgeExpiredTrash: vi.fn() }));

const purge = vi.mocked(purgeExpiredTrash);

const call = (authorization?: string) =>
  GET(
    new Request("http://localhost/api/cron/purge-trash", {
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  purge.mockResolvedValue(3);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/cron/purge-trash", () => {
  it("purges the trash for the cron job's secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");

    const response = await call("Bearer s3cret-value");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: 3 });
    expect(purge).toHaveBeenCalledOnce();
  });

  it("refuses a missing or wrong secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");

    for (const authorization of [undefined, "Bearer nope", "s3cret-value"]) {
      expect((await call(authorization)).status).toBe(401);
    }
    expect(purge).not.toHaveBeenCalled();
  });

  it("refuses everything when no secret is set", async () => {
    vi.stubEnv("CRON_SECRET", "");

    expect((await call("Bearer ")).status).toBe(401);
    expect(purge).not.toHaveBeenCalled();
  });
});
