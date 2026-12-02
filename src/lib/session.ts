import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { auth } from "@/lib/auth";

// The only user fields the app passes around. Keep it narrow so nothing sensitive
// from the session reaches client components by accident.
export type CurrentUser = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
};

/**
 * The signed-in user, or null. Validates the session against the database.
 * Cached for the rest of the request, so calling it in several places is cheap.
 *
 * It reads request headers, so under Cache Components a component that calls it
 * must sit inside a <Suspense> boundary.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, email, image } = session.user;
  return { id, name: name || null, email, image: image ?? null };
});

/**
 * The signed-in user, or a redirect to /sign-in. Use it in every page, server
 * action and route handler that reads or changes a user's data, and pass
 * the ID to the services, which only touch what the user can see (see
 * src/lib/library/scope.ts).
 *
 *   const { id: userId } = await requireUser();
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}
