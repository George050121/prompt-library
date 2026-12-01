import { describe, expect, it } from "vitest";

import { findSecrets, publicSecretNames, secretsIn } from "./secret-scan";

describe("secretsIn", () => {
  it("picks out the variables that hold secrets", () => {
    expect(
      secretsIn({
        ANTHROPIC_API_KEY: "e2e-fake-key-123",
        BETTER_AUTH_SECRET: "a-long-random-secret",
        GITHUB_CLIENT_SECRET: "  0123456789abcdef  ",
        CRON_SECRET: "another-long-secret",
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/db",
        BETTER_AUTH_URL: "http://localhost:3000",
        GITHUB_CLIENT_ID: "not-a-secret-id",
        PATH: "/usr/bin:/bin",
      }),
    ).toEqual([
      { name: "ANTHROPIC_API_KEY", value: "e2e-fake-key-123" },
      { name: "BETTER_AUTH_SECRET", value: "a-long-random-secret" },
      { name: "GITHUB_CLIENT_SECRET", value: "0123456789abcdef" },
      { name: "CRON_SECRET", value: "another-long-secret" },
      {
        name: "DATABASE_URL",
        value: "postgresql://postgres:postgres@localhost:5432/db",
      },
    ]);
  });

  it("leaves out empty and short values, which would match by chance", () => {
    expect(
      secretsIn({ CRON_SECRET: "", API_KEY: "abc", TOKEN: undefined }),
    ).toEqual([]);
  });

  it("leaves out NEXT_PUBLIC_ variables, which are public by design", () => {
    expect(
      secretsIn({
        NEXT_PUBLIC_SENTRY_DSN: "https://abc@o1.ingest.sentry.io/2",
      }),
    ).toEqual([]);
  });
});

describe("publicSecretNames", () => {
  it("flags secrets put in NEXT_PUBLIC_ variables", () => {
    expect(
      publicSecretNames({
        NEXT_PUBLIC_ANTHROPIC_API_KEY: "x",
        NEXT_PUBLIC_CRON_SECRET: "x",
        NEXT_PUBLIC_SENTRY_DSN: "x",
        NEXT_PUBLIC_VERCEL_ENV: "x",
        ANTHROPIC_API_KEY: "x",
      }),
    ).toEqual(["NEXT_PUBLIC_ANTHROPIC_API_KEY", "NEXT_PUBLIC_CRON_SECRET"]);
  });
});

describe("findSecrets", () => {
  const secrets = [
    { name: "BETTER_AUTH_SECRET", value: "a-long-random-secret" },
    { name: "CRON_SECRET", value: "another-long-secret" },
  ];

  it("names the secrets the text contains", () => {
    expect(findSecrets('const s="a-long-random-secret";', secrets)).toEqual([
      "BETTER_AUTH_SECRET",
    ]);
  });

  it("spots keys by their shape, whatever variable they came from", () => {
    const claudeKey = `sk-ant-api03-${"x".repeat(40)}`;
    const githubToken = `ghp_${"a".repeat(36)}`;
    expect(findSecrets(`fetch(u,{key:"${claudeKey}"})`, [])).toEqual([
      "a Claude API key",
    ]);
    expect(findSecrets(`t="${githubToken}"`, [])).toEqual(["a GitHub token"]);
  });

  it("finds nothing in ordinary code", () => {
    expect(
      findSecrets(
        'console.warn("ANTHROPIC_API_KEY is not set");const sk="sk-ant-";',
        secrets,
      ),
    ).toEqual([]);
  });
});
