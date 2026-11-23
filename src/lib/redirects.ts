/**
 * Turns an untrusted `?callbackURL=` value into a safe place to send the user
 * after sign-in: a path on this site, or "/" for anything else. This stops the
 * sign-in page from being used as an open redirect to another website.
 */
export function safeCallbackURL(value: string | string[] | undefined): string {
  const url = Array.isArray(value) ? value[0] : value;
  if (
    !url ||
    !url.startsWith("/") ||
    // "//evil.com" and "/\evil.com" are treated by browsers as other websites.
    url.startsWith("//") ||
    url.startsWith("/\\")
  ) {
    return "/";
  }
  return url;
}
