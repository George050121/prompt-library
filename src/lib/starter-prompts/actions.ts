"use server";

import { refresh } from "next/cache";

import type { ImportResult } from "@/lib/import-export/format";
import { importLibrary } from "@/lib/import-export/service";
import type { ActionResult } from "@/lib/prompts/actions";
import { requireUser } from "@/lib/session";

import { starterBundleAt } from "./data";

/**
 * Adds the starter prompts to the signed-in user's library, in the Starter
 * prompts folder. Ones already there are skipped, so adding them twice is
 * harmless.
 */
export async function addStarterPromptsAction(): Promise<
  ActionResult<ImportResult>
> {
  const { id: ownerId } = await requireUser();
  const now = new Date();
  const result = await importLibrary(
    ownerId,
    starterBundleAt(now),
    "skip",
    now,
  );
  refresh();
  return { ok: true, data: result };
}
