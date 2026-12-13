import type { NextRequest } from "next/server";

import { copyableItem, skillExportFiles } from "@/lib/catalog/copies";
import { getCatalogItem } from "@/lib/catalog/discover";
import { exportFileName } from "@/lib/import-export/format";
import { getCurrentUser } from "@/lib/session";
import { createZip } from "@/lib/zip";

// Downloads a Discover item as a Claude Code skill (PRO-58): a zip to unzip at
// the top of a repository, laid out as PRO-54's export of prompts is. The app
// fetches it (see DownloadLink) and shows a problem's plain text as a
// message; opened as a link, the text is the page.

export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/discover/[id]/skill">,
) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) {
    const signIn = new URL("/sign-in", request.url);
    signIn.searchParams.set("callbackURL", `/discover/${id}`);
    return Response.redirect(signIn, 303);
  }

  const item = await getCatalogItem(id);
  if (!item) {
    return text("This skill is no longer on Discover.", 404);
  }
  const copyable = copyableItem(item);
  if (!copyable) {
    return text(
      "This skill’s license doesn’t let Prompt Library copy it. Get it from its source.",
      403,
    );
  }

  const now = new Date();
  return new Response(createZip(skillExportFiles(copyable, now), now), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${exportFileName("claude-code", item.name, now)}"`,
      "cache-control": "no-store",
    },
  });
}

function text(message: string, status: number) {
  return new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
