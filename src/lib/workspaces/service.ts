import "server-only";

import type { Prisma, WorkspaceRole } from "@/generated/prisma/client";
import { DEFAULT_CATEGORIES } from "@/lib/categories/defaults";
import { prisma } from "@/lib/db";

import {
  hashInviteToken,
  INVITE_LIFETIME_MS,
  isInviteToken,
  newInviteToken,
} from "./invites";
import type { WorkspaceInput } from "./schemas";

// Data access for workspaces (PRO-49). Every function takes the signed-in
// user's ID and checks their membership first. To someone who isn't a member,
// a workspace doesn't exist: they get WorkspaceNotFoundError, never "forbidden",
// so a URL doesn't reveal that a workspace is there.
//
// Changes to members run in a transaction holding a lock for the workspace,
// so two admins acting at once can't leave it without an admin.

export class WorkspaceNotFoundError extends Error {
  constructor() {
    super("Workspace not found.");
    this.name = "WorkspaceNotFoundError";
  }
}

/** Something the workspace's rules don't allow, with a message to show. */
export class WorkspaceRuleError extends Error {
  readonly field = "form";
  constructor(message: string) {
    super(message);
    this.name = "WorkspaceRuleError";
  }
}

const ONLY_ADMINS = "Only admins can do that.";
const NEEDS_AN_ADMIN =
  "A workspace needs at least one admin. Make someone else an admin first.";
const NOT_A_MEMBER = "They’re no longer in this workspace.";

export type WorkspaceSummary = {
  id: string;
  name: string;
  /** The signed-in user's role. */
  role: WorkspaceRole;
  memberCount: number;
};

export type WorkspaceMemberDTO = {
  userId: string;
  name: string | null;
  image: string | null;
  role: WorkspaceRole;
  joinedAt: Date;
};

export type WorkspaceDetails = {
  id: string;
  name: string;
  /** The signed-in user's role. */
  role: WorkspaceRole;
  /** Admins first, then by name. */
  members: WorkspaceMemberDTO[];
  /** Invite links that work now. Only admins see them. */
  invites: { active: number; lastExpiresAt: Date | null } | null;
};

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/** Holds the workspace's lock until the transaction ends. */
async function lockWorkspace(tx: Tx, workspaceId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`workspace:${workspaceId}`}, 0))`;
}

/**
 * The user's membership of a workspace. Throws WorkspaceNotFoundError if they
 * aren't a member, and WorkspaceRuleError if `role` is "ADMIN" and they aren't
 * one. Use it before reading or changing anything in a workspace.
 */
export async function requireMembership(
  userId: string,
  workspaceId: string,
  role?: "ADMIN",
  db: Db = prisma,
): Promise<{ role: WorkspaceRole }> {
  const membership = await db.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { role: true },
  });
  if (!membership) throw new WorkspaceNotFoundError();
  if (role === "ADMIN" && membership.role !== "ADMIN") {
    throw new WorkspaceRuleError(ONLY_ADMINS);
  }
  return membership;
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
  a.name.localeCompare(b.name);

/** The user's workspaces, by name. */
export async function listWorkspaces(
  userId: string,
): Promise<WorkspaceSummary[]> {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId },
    select: {
      role: true,
      workspace: {
        select: { id: true, name: true, _count: { select: { members: true } } },
      },
    },
  });
  return memberships
    .map(({ role, workspace }) => ({
      id: workspace.id,
      name: workspace.name,
      role,
      memberCount: workspace._count.members,
    }))
    .sort(byName);
}

/** Makes a workspace with the user as its admin. */
export async function createWorkspace(
  userId: string,
  input: WorkspaceInput,
): Promise<WorkspaceSummary> {
  // A new workspace starts with the default categories, as a new user does.
  const workspace = await prisma.workspace.create({
    data: {
      name: input.name,
      members: { create: { userId, role: "ADMIN" } },
      categories: {
        create: DEFAULT_CATEGORIES.map((category, index) => ({
          ...category,
          sortOrder: index,
          createdById: userId,
        })),
      },
    },
    select: { id: true, name: true },
  });
  return { ...workspace, role: "ADMIN", memberCount: 1 };
}

const rolePriority: Record<WorkspaceRole, number> = { ADMIN: 0, MEMBER: 1 };

/** A workspace with its members, or null if the user isn't one of them. */
export async function getWorkspace(
  userId: string,
  workspaceId: string,
  now = new Date(),
): Promise<WorkspaceDetails | null> {
  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, members: { some: { userId } } },
    select: {
      id: true,
      name: true,
      members: {
        select: {
          userId: true,
          role: true,
          createdAt: true,
          user: { select: { name: true, image: true } },
        },
      },
    },
  });
  if (!workspace) return null;

  const members = workspace.members
    .map((member) => ({
      userId: member.userId,
      name: member.user.name || null,
      image: member.user.image,
      role: member.role,
      joinedAt: member.createdAt,
    }))
    .sort(
      (a, b) =>
        rolePriority[a.role] - rolePriority[b.role] ||
        (a.name ?? "").localeCompare(b.name ?? "", "en", {
          sensitivity: "base",
        }) ||
        a.joinedAt.getTime() - b.joinedAt.getTime(),
    );
  const role = members.find((member) => member.userId === userId)!.role;

  let invites: WorkspaceDetails["invites"] = null;
  if (role === "ADMIN") {
    const active = await prisma.workspaceInvite.aggregate({
      where: { workspaceId, revokedAt: null, expiresAt: { gt: now } },
      _count: { _all: true },
      _max: { expiresAt: true },
    });
    invites = {
      active: active._count._all,
      lastExpiresAt: active._max.expiresAt,
    };
  }

  return { id: workspace.id, name: workspace.name, role, members, invites };
}

/** Renames a workspace. Admins only. */
export async function renameWorkspace(
  userId: string,
  workspaceId: string,
  input: WorkspaceInput,
): Promise<{ id: string; name: string }> {
  await requireMembership(userId, workspaceId, "ADMIN");
  return prisma.workspace.update({
    where: { id: workspaceId },
    data: { name: input.name },
    select: { id: true, name: true },
  });
}

/**
 * Deletes a workspace and everything in it, for every member. Admins only.
 * Resolves to how many members it had.
 */
export async function deleteWorkspace(
  userId: string,
  workspaceId: string,
): Promise<{ members: number }> {
  return prisma.$transaction(async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await requireMembership(userId, workspaceId, "ADMIN", tx);
    const members = await tx.workspaceMember.count({ where: { workspaceId } });
    await tx.workspace.delete({ where: { id: workspaceId } });
    return { members };
  });
}

/**
 * Makes an invite link that works for 7 days. Admins only. Resolves to the
 * link's token, which isn't stored and can't be read back later.
 */
export async function createInvite(
  userId: string,
  workspaceId: string,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  await requireMembership(userId, workspaceId, "ADMIN");
  const token = newInviteToken();
  const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS);
  await prisma.workspaceInvite.create({
    data: {
      workspaceId,
      tokenHash: hashInviteToken(token),
      createdById: userId,
      expiresAt,
    },
  });
  return { token, expiresAt };
}

/**
 * Turns off every invite link that still works, so nobody new can join with
 * them. Admins only. Resolves to how many it turned off.
 */
export async function revokeInvites(
  userId: string,
  workspaceId: string,
  now = new Date(),
): Promise<{ revoked: number }> {
  await requireMembership(userId, workspaceId, "ADMIN");
  const { count } = await prisma.workspaceInvite.updateMany({
    where: { workspaceId, revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now },
  });
  return { revoked: count };
}

/** What an invite link leads to, for the join page. */
export type InviteLookup =
  /** No such link. */
  | { status: "invalid" }
  /** The user is in the workspace already, whatever the link's state. */
  | { status: "member"; workspace: { id: string; name: string } }
  | { status: "expired" | "revoked"; workspace: { name: string } }
  | {
      status: "valid";
      workspace: { id: string; name: string; memberCount: number };
      /** The name of the admin who made the link, if known. */
      invitedBy: string | null;
    };

async function findInvite(db: Db, token: string) {
  if (!isInviteToken(token)) return null;
  return db.workspaceInvite.findUnique({
    where: { tokenHash: hashInviteToken(token) },
    select: {
      workspaceId: true,
      expiresAt: true,
      revokedAt: true,
      createdBy: { select: { name: true } },
      workspace: {
        select: { name: true, _count: { select: { members: true } } },
      },
    },
  });
}

type FoundInvite = NonNullable<Awaited<ReturnType<typeof findInvite>>>;

function inviteState(invite: FoundInvite, now: Date) {
  if (invite.revokedAt) return "revoked";
  if (invite.expiresAt <= now) return "expired";
  return "valid";
}

/** Looks up an invite link's token for the signed-in user. */
export async function lookupInvite(
  userId: string,
  token: string,
  now = new Date(),
): Promise<InviteLookup> {
  const invite = await findInvite(prisma, token);
  if (!invite) return { status: "invalid" };

  const { workspaceId, workspace } = invite;
  const isMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { role: true },
  });
  if (isMember) {
    return {
      status: "member",
      workspace: { id: workspaceId, name: workspace.name },
    };
  }

  const state = inviteState(invite, now);
  if (state !== "valid") {
    return { status: state, workspace: { name: workspace.name } };
  }
  return {
    status: "valid",
    workspace: {
      id: workspaceId,
      name: workspace.name,
      memberCount: workspace._count.members,
    },
    invitedBy: invite.createdBy?.name || null,
  };
}

/** Why an invite link can't be used to join. */
export class InviteUnusableError extends Error {
  constructor(readonly reason: "invalid" | "expired" | "revoked") {
    super(
      {
        invalid: "This invite link doesn’t work. Ask for a new one.",
        expired: "This invite link has expired. Ask an admin for a new one.",
        revoked:
          "An admin turned off this invite link. Ask them for a new one.",
      }[reason],
    );
    this.name = "InviteUnusableError";
  }
}

/**
 * Joins the workspace an invite link is for, as a member. Someone who's in it
 * already stays as they are. Resolves to the workspace and whether they joined
 * just now.
 */
export async function acceptInvite(
  userId: string,
  token: string,
  now = new Date(),
): Promise<{ workspaceId: string; joined: boolean }> {
  const found = await findInvite(prisma, token);
  if (!found) throw new InviteUnusableError("invalid");
  const { workspaceId } = found;

  return prisma.$transaction(async (tx) => {
    // The workspace may have been deleted, or the link turned off, meanwhile.
    await lockWorkspace(tx, workspaceId);
    const invite = await findInvite(tx, token);
    if (!invite) throw new InviteUnusableError("invalid");

    const existing = await tx.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { role: true },
    });
    if (existing) return { workspaceId, joined: false };

    const state = inviteState(invite, now);
    if (state !== "valid") throw new InviteUnusableError(state);

    await tx.workspaceMember.create({
      data: { workspaceId, userId, role: "MEMBER" },
    });
    return { workspaceId, joined: true };
  });
}

async function adminCount(tx: Tx, workspaceId: string) {
  return tx.workspaceMember.count({ where: { workspaceId, role: "ADMIN" } });
}

async function findMember(tx: Tx, workspaceId: string, userId: string) {
  const member = await tx.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { role: true },
  });
  if (!member) throw new WorkspaceRuleError(NOT_A_MEMBER);
  return member;
}

/** Makes a member an admin, or an admin a member. Admins only. */
export async function setMemberRole(
  userId: string,
  workspaceId: string,
  memberId: string,
  role: WorkspaceRole,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await requireMembership(userId, workspaceId, "ADMIN", tx);
    const member = await findMember(tx, workspaceId, memberId);
    if (member.role === role) return;
    if (member.role === "ADMIN" && (await adminCount(tx, workspaceId)) <= 1) {
      throw new WorkspaceRuleError(NEEDS_AN_ADMIN);
    }
    await tx.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId, userId: memberId } },
      data: { role },
    });
  });
}

/** Takes someone out of a workspace. Admins only. */
export async function removeMember(
  userId: string,
  workspaceId: string,
  memberId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockWorkspace(tx, workspaceId);
    await requireMembership(userId, workspaceId, "ADMIN", tx);
    const member = await findMember(tx, workspaceId, memberId);
    if (member.role === "ADMIN" && (await adminCount(tx, workspaceId)) <= 1) {
      throw new WorkspaceRuleError(NEEDS_AN_ADMIN);
    }
    await tx.workspaceMember.delete({
      where: { workspaceId_userId: { workspaceId, userId: memberId } },
    });
  });
}

/** Leaves a workspace. Anyone can, except its last admin. */
export async function leaveWorkspace(
  userId: string,
  workspaceId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const { role } = await requireMembership(
      userId,
      workspaceId,
      undefined,
      tx,
    );
    if (role === "ADMIN" && (await adminCount(tx, workspaceId)) <= 1) {
      throw new WorkspaceRuleError(
        "You’re its only admin. Make someone else an admin before you leave, or delete the workspace.",
      );
    }
    await tx.workspaceMember.delete({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
  });
}
