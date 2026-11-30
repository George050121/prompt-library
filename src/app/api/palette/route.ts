import type { NextRequest } from "next/server";

import { paletteResults } from "@/lib/palette/service";
import { getCurrentUser } from "@/lib/session";

// The command palette's search: prompts and folders for what's typed. A
// route rather than a server action, so a search typed over can be dropped.

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json(
      { message: "You've been signed out. Sign in again to search." },
      { status: 401 },
    );
  }
  const query = request.nextUrl.searchParams.get("q") ?? "";
  return Response.json(await paletteResults(user.id, query), {
    headers: { "cache-control": "no-store" },
  });
}
