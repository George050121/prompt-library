// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { syncCatalog, type SyncReport } from "@/lib/catalog/sync";

import { GET } from "./route";

vi.mock("@/lib/catalog/sync", () => ({ syncCatalog: vi.fn() }));

const sync = vi.mocked(syncCatalog);

const call = (authorization?: string) =>
  GET(
    new Request("http://localhost/api/cron/sync-catalog", {
      headers: authorization ? { authorization } : {},
    }),
  );

const worked: SyncReport = {
  ok: true,
  sources: [{ key: "a", ok: true, items: 3, copied: 2, hidden: 0 }],
  warnings: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "s3cret-value");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/cron/sync-catalog", () => {
  it("syncs the catalog for the cron job's secret", async () => {
    sync.mockResolvedValue(worked);

    const response = await call("Bearer s3cret-value");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(worked);
    expect(sync).toHaveBeenCalledOnce();
  });

  it("answers 500 with the report when a source failed", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed: SyncReport = {
      ok: false,
      sources: [{ key: "a", ok: false, error: "GitHub answered 502." }],
      warnings: [],
    };
    sync.mockResolvedValue(failed);

    const response = await call("Bearer s3cret-value");

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual(failed);
    expect(error).toHaveBeenCalledOnce();
  });

  it("logs a warning, such as a token GitHub turned down, but answers 200", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warned: SyncReport = {
      ...worked,
      warnings: ["GitHub turned down GITHUB_TOKEN."],
    };
    sync.mockResolvedValue(warned);

    const response = await call("Bearer s3cret-value");

    expect(response.status).toBe(200);
    expect(error).toHaveBeenCalledWith(
      "Catalog sync: finished, with a warning.",
      JSON.stringify(warned),
    );
  });

  it("refuses a missing or wrong secret", async () => {
    for (const authorization of [undefined, "Bearer nope"]) {
      expect((await call(authorization)).status).toBe(401);
    }
    expect(sync).not.toHaveBeenCalled();
  });
});
