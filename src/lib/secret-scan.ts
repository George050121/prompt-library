// Looks for secrets in what the browser receives. Used after a build by
// scripts/check-client-bundle.ts, which reads every file the app sends to
// browsers. Reports which secret it found, never the secret itself.

type Env = Record<string, string | undefined>;

/** A secret to look for: the name of its variable, and its value. */
export type Secret = { name: string; value: string };

/** Environment variables that hold secrets, by name. */
const SECRET_NAME = /SECRET|TOKEN|PASSWORD|PRIVATE|API_KEY|^DATABASE_URL$/;

/**
 * Shorter values are left out: they'd match by chance, and a real secret is
 * never this short.
 */
const MIN_SECRET_LENGTH = 12;

/**
 * The secrets in the environment: variables named like one (ANTHROPIC_API_KEY,
 * BETTER_AUTH_SECRET, GITHUB_CLIENT_SECRET, CRON_SECRET, DATABASE_URL and so
 * on), with their values.
 */
export function secretsIn(env: Env): Secret[] {
  return Object.entries(env).flatMap(([name, raw]) => {
    const value = raw?.trim() ?? "";
    return !name.startsWith("NEXT_PUBLIC_") &&
      SECRET_NAME.test(name) &&
      value.length >= MIN_SECRET_LENGTH
      ? [{ name, value }]
      : [];
  });
}

/**
 * NEXT_PUBLIC_ variables named like a secret. Next.js builds every
 * NEXT_PUBLIC_ value into the browser's code, so a secret must never be one.
 * The Sentry DSN is public by design.
 */
export function publicSecretNames(env: Env): string[] {
  return Object.keys(env).filter(
    (name) =>
      name.startsWith("NEXT_PUBLIC_") &&
      name !== "NEXT_PUBLIC_SENTRY_DSN" &&
      /KEY|SECRET|TOKEN|PASSWORD|PRIVATE/.test(name),
  );
}

/** What well-known kinds of key look like, whatever variable they're in. */
const KEY_SHAPES: { name: string; pattern: RegExp }[] = [
  { name: "a Claude API key", pattern: /sk-ant-[a-z]+\d*-[\w-]{20,}/ },
  { name: "a GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}/ },
];

/**
 * What in `text` looks like a secret: the names of the secrets whose values
 * it contains, and the kinds of key it contains.
 */
export function findSecrets(text: string, secrets: Secret[]): string[] {
  return [
    ...secrets
      .filter(({ value }) => text.includes(value))
      .map(({ name }) => name),
    ...KEY_SHAPES.filter(({ pattern }) => pattern.test(text)).map(
      ({ name }) => name,
    ),
  ];
}
