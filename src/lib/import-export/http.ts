import "server-only";

import type { z } from "zod";

import { readJsonBody } from "@/lib/request-body";
import { getCurrentUser } from "@/lib/session";

import { IMPORT_LIMITS, withoutNul } from "./format";

// The checks both import routes make before doing anything: the session, the
// size of what was sent, and its shape.

// Room for the JSON the page wraps the files' text in.
const MAX_REQUEST_BYTES = IMPORT_LIMITS.bytes * 1.5;

const fail = (message: string, status: number) =>
  Response.json({ message }, { status });

export async function readImportRequest<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<
  | { ok: true; userId: string; input: z.output<Schema> }
  | { ok: false; response: Response }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: fail(
        "You've been signed out. Sign in again to import prompts.",
        401,
      ),
    };
  }
  const body = await readJsonBody(request, MAX_REQUEST_BYTES, withoutNul);
  if (!body.ok) {
    return {
      ok: false,
      response:
        body.status === 413
          ? fail("That's too much to import at once. Import it in parts.", 413)
          : fail("Check what you sent.", 400),
    };
  }
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) {
    return {
      ok: false,
      response: fail(
        parsed.error.issues[0]?.message ?? "Check what you sent.",
        400,
      ),
    };
  }
  return { ok: true, userId: user.id, input: parsed.data };
}
