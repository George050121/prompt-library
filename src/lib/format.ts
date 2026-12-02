// Small display helpers shared by server and client components.

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * 60],
  ["month", 30 * 24 * 60 * 60],
  ["week", 7 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
];

/** "just now", "5 minutes ago", "yesterday", "3 weeks ago", "last year"… */
export function formatRelativeTime(date: Date, now: Date = new Date()): string {
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  if (Math.abs(seconds) < 45) return "just now";
  // Round the size, then apply the sign: Math.round(-1.5) is -1, which would make
  // past dates round differently from future ones.
  const rounded = (size: number) =>
    Math.sign(seconds) * Math.round(Math.abs(seconds) / size);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(rounded(size), unit);
  }
  return relative.format(rounded(60), "minute");
}

const absolute = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** "Nov 22, 2026, 3:04 PM", for tooltips next to relative times. */
export function formatDateTime(date: Date): string {
  return absolute.format(date);
}

/**
 * The start of a prompt for previews. Keeps line breaks (cards clamp to a few
 * lines with CSS) but collapses blank lines so they don't use up the preview,
 * and cuts long text at a word boundary.
 */
export function excerpt(text: string, maxLength = 280): string {
  const trimmed = text.trim().replace(/\n\s*\n/g, "\n");
  if (trimmed.length <= maxLength) return trimmed;
  const cut = trimmed.slice(0, maxLength);
  const lastSpace = cut.search(/\s\S*$/);
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** "1 prompt", "21 prompts". */
export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;
}

/** Text cut to `max` characters with an ellipsis, for titles in toasts. */
export function shorten(text: string, max = 60): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * A Claude model's name for people: "claude-opus-5-5" is "Claude Opus 5.5".
 * Anything that doesn't look like a Claude model ID is shown as it is.
 */
export function modelName(id: string): string {
  const match = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id);
  if (!match) return id;
  const [, family, major, minor] = match;
  const version = minor === undefined ? major : `${major}.${minor}`;
  return `Claude ${family!.charAt(0).toUpperCase()}${family!.slice(1)} ${version}`;
}

const dollars = new Intl.NumberFormat("en", {
  style: "currency",
  currency: "USD",
});

/** "$0.84", "$0.00", or "less than $0.01" for a fraction of a cent. */
export function formatCost(dollarAmount: number): string {
  if (dollarAmount > 0 && dollarAmount < 0.005) return "less than $0.01";
  return dollars.format(dollarAmount);
}

/** "Ada", "Ada and Grace", or "Ada, Grace and Linus". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
