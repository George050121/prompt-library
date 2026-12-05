"use server";

import { refresh } from "next/cache";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Hiding and showing the Get started guide (PRO-56). It's remembered on the
// user, so it stays hidden on every device.

/** Hides the Get started guide on All prompts. */
export async function hideGetStartedAction(): Promise<void> {
  const { id: userId } = await requireUser();
  await service.setGetStartedHidden(userId, true);
  refresh();
}

/** Shows the Get started guide on All prompts again. */
export async function showGetStartedAction(): Promise<void> {
  const { id: userId } = await requireUser();
  await service.setGetStartedHidden(userId, false);
  refresh();
}
