import { timingSafeEqual } from "node:crypto";

import { purgeExpiredTrash } from "@/lib/prompts/service";

// Deletes prompts that have been in the trash longer than 30 days. Vercel Cron
// calls it daily (see vercel.json) with `Authorization: Bearer $CRON_SECRET`.
// Without CRON_SECRET set, it refuses every request. Until it runs, expired
// prompts are already hidden from the trash and can't be restored.

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const deleted = await purgeExpiredTrash();
  return Response.json({ deleted });
}
