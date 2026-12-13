import { timingSafeEqual } from "node:crypto";

// Vercel Cron calls the routes in src/app/api/cron on the schedules in
// vercel.json, with `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET
// set, every request is refused.

/** Whether this request comes from Vercel Cron. */
export function isCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
