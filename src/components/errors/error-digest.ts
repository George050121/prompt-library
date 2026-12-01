/**
 * The id Next.js gives an error thrown on the server, to find it in the
 * server's logs (and in Sentry, if monitoring is on). The message itself is
 * hidden in production.
 */
export function errorDigest(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" && digest !== "" ? digest : undefined;
}
