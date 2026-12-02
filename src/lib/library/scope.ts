import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireMembership } from "@/lib/workspaces/service";

// Libraries: every prompt, folder, category and tag is in someone's own
// library or in a workspace's (see the top of prisma/schema.prisma). This is
// the one place the rule for who can see what lives. A user can see:
// - their own library, and
// - the library of every workspace they're a member of.
// Membership is checked by each query itself, so someone removed from a
// workspace loses access at once. To everyone else, a row doesn't exist.

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/**
 * A library: someone's own (`ownerId`) or a workspace's (`workspaceId`).
 * Spread it into a `where` to look only in that library, or into `data` to
 * put a row in it.
 */
export type Library =
  | { ownerId: string; workspaceId: null }
  | { ownerId: null; workspaceId: string };

/** A row's library columns. */
export type InLibrary = { ownerId: string | null; workspaceId: string | null };

/** The library columns, for a Prisma `select`. */
export const librarySelect = { ownerId: true, workspaceId: true } as const;

/** The user's own library. */
export function ownLibrary(userId: string): Library {
  return { ownerId: userId, workspaceId: null };
}

/** The library a row is in. */
export function libraryOf(row: InLibrary): Library {
  if (row.workspaceId !== null) {
    return { ownerId: null, workspaceId: row.workspaceId };
  }
  if (row.ownerId !== null) return { ownerId: row.ownerId, workspaceId: null };
  throw new Error("Every row is in a library.");
}

export function sameLibrary(a: InLibrary, b: InLibrary): boolean {
  return a.ownerId === b.ownerId && a.workspaceId === b.workspaceId;
}

/**
 * A `where` for the rows a user can see: those in their own library and in
 * the workspaces they're a member of. For prompts, folders, categories and
 * tags. It uses `OR`, so put it in an `AND` next to another `OR`.
 */
export function visibleTo(userId: string) {
  return {
    OR: [{ ownerId: userId }, { workspace: { members: { some: { userId } } } }],
  };
}

/** A column of a table in raw SQL, with the table's alias if it has one. */
function column(name: "ownerId" | "workspaceId", table?: string) {
  return Prisma.raw(table ? `${table}."${name}"` : `"${name}"`);
}

/**
 * visibleTo for raw SQL: a condition on a table's "ownerId" and
 * "workspaceId". `table` is the table's alias in the query, if it has one.
 */
export function visibleToSql(userId: string, table?: string): Prisma.Sql {
  return Prisma.sql`(${column("ownerId", table)} = ${userId} OR ${column("workspaceId", table)} IN (SELECT "workspaceId" FROM "WorkspaceMember" WHERE "userId" = ${userId}))`;
}

/** A condition for the rows in one library, for raw SQL. */
export function librarySql(library: Library, table?: string): Prisma.Sql {
  return library.workspaceId !== null
    ? Prisma.sql`${column("workspaceId", table)} = ${library.workspaceId}`
    : Prisma.sql`${column("ownerId", table)} = ${library.ownerId}`;
}

/**
 * The library a user asks for: their own (no workspace ID) or a workspace's.
 * Throws WorkspaceNotFoundError if they aren't a member of the workspace.
 */
export async function libraryFor(
  userId: string,
  workspaceId: string | null | undefined,
  db: Db = prisma,
): Promise<Library> {
  if (workspaceId === null || workspaceId === undefined) {
    return ownLibrary(userId);
  }
  await requireMembership(userId, workspaceId, undefined, db);
  return { ownerId: null, workspaceId };
}

/**
 * Takes a lock, for the rest of the transaction, on one kind of row in each
 * library, so changes to them happen one at a time: two changes can't both
 * find a name free, say. Locks are taken in a fixed order (by key), and
 * every transaction that takes both kinds takes "folders" first, so two
 * transactions never wait on each other.
 */
export async function lockLibraries(
  tx: Tx,
  kind: "folders" | "categories",
  ...libraries: Library[]
): Promise<void> {
  const keys = [
    ...new Set(
      libraries.map((library) =>
        library.workspaceId !== null
          ? `${kind}:workspace:${library.workspaceId}`
          : `${kind}:${library.ownerId}`,
      ),
    ),
  ].sort();
  for (const key of keys) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}
