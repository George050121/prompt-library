"use server";

import { refresh } from "next/cache";

import { requireUser } from "@/lib/session";

import {
  type CatalogCopyFailure,
  CatalogCopyError,
  copyCatalogItemToOwnLibrary,
} from "./discover";

// Server actions for Discover (PRO-58). Like the others, each checks the
// session and returns a result a page can show instead of throwing.

export type AddToLibraryResult =
  { ok: true; data: { id: string } } | { ok: false; error: CatalogCopyFailure };

/**
 * Adds a Discover item to the user's own library as a prompt. Returns the
 * new prompt's ID, for opening it.
 */
export async function addCatalogItemToMyLibraryAction(
  id: string,
): Promise<AddToLibraryResult> {
  const { id: userId } = await requireUser();
  if (typeof id !== "string" || !id) return { ok: false, error: "not_found" };
  let copyId: string;
  try {
    copyId = await copyCatalogItemToOwnLibrary(userId, id);
  } catch (error) {
    if (error instanceof CatalogCopyError) {
      return { ok: false, error: error.reason };
    }
    throw error;
  }
  // The sidebar counts the user's unfiled prompts.
  refresh();
  return { ok: true, data: { id: copyId } };
}
