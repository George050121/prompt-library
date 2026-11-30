import { importBundleSchema } from "@/lib/import-export/format";
import { readImportRequest } from "@/lib/import-export/http";
import { previewImport } from "@/lib/import-export/service";

// What an import would do: which prompts are already in the library, and the
// folders, categories and tags it would create. Changes nothing.

export async function POST(request: Request) {
  const read = await readImportRequest(request, importBundleSchema);
  if (!read.ok) return read.response;
  return Response.json(await previewImport(read.userId, read.input));
}
