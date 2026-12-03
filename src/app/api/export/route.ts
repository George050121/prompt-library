import type { NextRequest } from "next/server";

import { claudeCodeZip } from "@/lib/import-export/claude-code";
import { exportFileName, isExportType } from "@/lib/import-export/format";
import { markdownZip } from "@/lib/import-export/markdown-zip";
import { exportLibrary } from "@/lib/import-export/service";
import { getCurrentUser } from "@/lib/session";

// Downloads the signed-in user's library, or one folder of it, as a JSON
// file, a zip of Markdown files, or a zip of Claude Code commands. The app
// fetches it (see ExportLink) and shows a problem's plain text as a message;
// opened as a link, the text is the page.

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    const signIn = new URL("/sign-in", request.url);
    signIn.searchParams.set("callbackURL", "/settings");
    return Response.redirect(signIn, 303);
  }

  const { searchParams } = request.nextUrl;
  const type = searchParams.get("type") ?? "json";
  if (!isExportType(type)) {
    return text("Export as JSON, Markdown or Claude Code commands.", 400);
  }
  const folderId = searchParams.get("folder") ?? undefined;
  const now = new Date();
  const file = await exportLibrary(user.id, { folderId }, now);
  if (!file) {
    return text("This folder no longer exists. It may have been deleted.", 404);
  }

  // A folder's export starts with the folder itself.
  const folderName = folderId ? (file.folders[0]?.[0] ?? null) : null;
  const headers = {
    "content-disposition": `attachment; filename="${exportFileName(type, folderName, now)}"`,
    "cache-control": "no-store",
  };
  if (type === "json") {
    return new Response(JSON.stringify(file, null, 2), {
      headers: {
        ...headers,
        "content-type": "application/json; charset=utf-8",
      },
    });
  }
  const zip = type === "claude-code" ? claudeCodeZip(file) : markdownZip(file);
  return new Response(zip, {
    headers: { ...headers, "content-type": "application/zip" },
  });
}

function text(message: string, status: number) {
  return new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
