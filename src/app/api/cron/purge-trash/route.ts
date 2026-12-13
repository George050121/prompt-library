import { isCronRequest } from "@/lib/cron";
import { purgeExpiredTrash } from "@/lib/prompts/service";

// Deletes prompts that have been in the trash longer than 30 days. Vercel Cron
// calls it daily (see vercel.json and src/lib/cron.ts). Until it runs, expired
// prompts are already hidden from the trash and can't be restored.

export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const deleted = await purgeExpiredTrash();
  return Response.json({ deleted });
}
