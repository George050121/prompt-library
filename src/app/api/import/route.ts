import { importRequestSchema } from "@/lib/import-export/format";
import { readImportRequest } from "@/lib/import-export/http";
import { importLibrary } from "@/lib/import-export/service";

// Imports prompts, with the folders, categories and tags they need. A route
// rather than a server action, since an import can be several megabytes.

export async function POST(request: Request) {
  const read = await readImportRequest(request, importRequestSchema);
  if (!read.ok) return read.response;
  const { bundle, duplicates } = read.input;
  return Response.json(await importLibrary(read.userId, bundle, duplicates));
}
