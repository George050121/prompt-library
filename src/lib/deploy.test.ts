import { describe, expect, it } from "vitest";

import { authBaseURL, migrationPlan } from "./deploy";

const POOLED =
  "postgresql://app:pw-secret-123@ep-cool-name-123-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
const DIRECT =
  "postgresql://app:pw-secret-123@ep-cool-name-123.us-east-2.aws.neon.tech/neondb?sslmode=require";

describe("migrationPlan", () => {
  it("migrates production over the direct connection", () => {
    expect(
      migrationPlan({
        VERCEL_ENV: "production",
        DATABASE_URL: POOLED,
        DATABASE_URL_UNPOOLED: DIRECT,
      }),
    ).toEqual({
      ok: true,
      environment: "production",
      databaseUrl: DIRECT,
      target: "ep-cool-name-123.us-east-2.aws.neon.tech/neondb",
    });
  });

  it("uses DATABASE_URL when there's no direct one", () => {
    const plan = migrationPlan({
      VERCEL_ENV: "production",
      DATABASE_URL: POOLED,
      DATABASE_URL_UNPOOLED: " ",
    });
    expect(plan).toMatchObject({ ok: true, databaseUrl: POOLED });
  });

  it("migrates a preview only once it has a database of its own", () => {
    const preview = {
      VERCEL_ENV: "preview",
      DATABASE_URL: POOLED,
      DATABASE_URL_UNPOOLED: DIRECT,
    };
    const stopped = migrationPlan(preview);
    expect(stopped.ok).toBe(false);
    expect(!stopped.ok && stopped.message).toContain(
      'set PREVIEW_DATABASE to "separate" for Preview',
    );

    expect(migrationPlan({ ...preview, PREVIEW_DATABASE: "yes" }).ok).toBe(
      false,
    );
    expect(
      migrationPlan({ ...preview, PREVIEW_DATABASE: "separate" }),
    ).toMatchObject({ ok: true, environment: "preview", databaseUrl: DIRECT });
  });

  it("stops without a database", () => {
    const production = migrationPlan({ VERCEL_ENV: "production" });
    expect(!production.ok && production.message).toContain(
      "DATABASE_URL isn't set for production",
    );
    const preview = migrationPlan({
      VERCEL_ENV: "preview",
      PREVIEW_DATABASE: "separate",
    });
    expect(!preview.ok && preview.message).toContain(
      "DATABASE_URL isn't set for this preview",
    );
  });

  it("stops off Vercel, and in Vercel's development environment", () => {
    for (const env of [{}, { VERCEL_ENV: "development" }]) {
      const plan = migrationPlan({ ...env, DATABASE_URL: DIRECT });
      expect(!plan.ok && plan.message).toContain("npm run db:deploy");
    }
  });

  it("never repeats a connection string it can't use", () => {
    for (const DATABASE_URL of [
      "not a url pw-secret-123",
      "mysql://app:pw-secret-123@db.example.com/app",
    ]) {
      const plan = migrationPlan({ VERCEL_ENV: "production", DATABASE_URL });
      expect(plan.ok).toBe(false);
      expect(!plan.ok && plan.message).not.toContain("pw-secret-123");
    }
  });

  it("names where it migrates without the password", () => {
    const plan = migrationPlan({
      VERCEL_ENV: "production",
      DATABASE_URL: DIRECT,
    });
    expect(plan.ok && plan.target).not.toContain("pw-secret-123");
  });
});

describe("authBaseURL", () => {
  it("leaves production and local runs to BETTER_AUTH_URL", () => {
    expect(authBaseURL({})).toBeUndefined();
    expect(
      authBaseURL({
        VERCEL_ENV: "production",
        VERCEL_URL: "prompt-library-abc123-team.vercel.app",
      }),
    ).toBeUndefined();
  });

  it("trusts a preview's branch and deployment addresses, over HTTPS", () => {
    expect(
      authBaseURL({
        VERCEL_ENV: "preview",
        VERCEL_URL: "prompt-library-abc123-team.vercel.app",
        VERCEL_BRANCH_URL: "prompt-library-git-fix-search-team.vercel.app",
        BETTER_AUTH_URL: "https://prompts.example.com",
      }),
    ).toEqual({
      allowedHosts: [
        "prompt-library-git-fix-search-team.vercel.app",
        "prompt-library-abc123-team.vercel.app",
      ],
      fallback: "https://prompt-library-git-fix-search-team.vercel.app",
      protocol: "https",
    });
  });

  it("works with only the deployment address", () => {
    expect(
      authBaseURL({
        VERCEL_ENV: "preview",
        VERCEL_URL: "prompt-library-abc123-team.vercel.app",
        VERCEL_BRANCH_URL: "",
      }),
    ).toEqual({
      allowedHosts: ["prompt-library-abc123-team.vercel.app"],
      fallback: "https://prompt-library-abc123-team.vercel.app",
      protocol: "https",
    });
  });

  it("falls back to BETTER_AUTH_URL if Vercel gives no address", () => {
    expect(authBaseURL({ VERCEL_ENV: "preview" })).toBeUndefined();
  });
});
