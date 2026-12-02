import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";

import { hashInviteToken, INVITE_LIFETIME_MS, newInviteToken } from "./invites";
import {
  acceptInvite,
  createInvite,
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  InviteUnusableError,
  leaveWorkspace,
  listWorkspaces,
  lookupInvite,
  removeMember,
  renameWorkspace,
  requireMembership,
  revokeInvites,
  setMemberRole,
  WorkspaceNotFoundError,
  WorkspaceRuleError,
} from "./service";

// Runs against the test database (see vitest.config.mts). Every test gets new
// users: Ada makes a workspace, Grace joins it, and Linus is never in it.

const userIds: string[] = [];
let ada: string;
let grace: string;
let linus: string;

async function newUser(name: string) {
  const user = await prisma.user.create({
    data: { name, email: `workspace-${randomUUID()}@example.test` },
  });
  userIds.push(user.id);
  return user.id;
}

beforeEach(async () => {
  ada = await newUser("Ada");
  grace = await newUser("Grace");
  linus = await newUser("Linus");
});

afterAll(async () => {
  // Workspaces whose members are all gone go too.
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.workspace.deleteMany({ where: { members: { none: {} } } });
  await prisma.$disconnect();
});

/** Ada's workspace, with Grace in it as a member. */
async function teamWithGrace() {
  const { id } = await createWorkspace(ada, { name: "Design team" });
  const { token } = await createInvite(ada, id);
  await acceptInvite(grace, token);
  return id;
}

const notFound = expect.any(WorkspaceNotFoundError);
const rule = (message: string | RegExp) =>
  expect.objectContaining({
    name: "WorkspaceRuleError",
    message:
      typeof message === "string" ? message : expect.stringMatching(message),
  });

describe("creating and listing workspaces", () => {
  it("makes the creator its admin", async () => {
    const created = await createWorkspace(ada, { name: "Design team" });
    expect(created).toMatchObject({ role: "ADMIN", memberCount: 1 });

    const workspace = await getWorkspace(ada, created.id);
    expect(workspace?.members).toEqual([
      expect.objectContaining({ userId: ada, name: "Ada", role: "ADMIN" }),
    ]);
    expect(workspace?.invites).toEqual({ active: 0, lastExpiresAt: null });
  });

  it("lists only the user's workspaces, by name", async () => {
    await createWorkspace(ada, { name: "marketing" });
    await createWorkspace(ada, { name: "Design" });
    await createWorkspace(grace, { name: "Grace's team" });

    const listed = await listWorkspaces(ada);
    expect(listed.map((workspace) => workspace.name)).toEqual([
      "Design",
      "marketing",
    ]);
    expect(await listWorkspaces(linus)).toEqual([]);
  });

  it("lists admins first, then members by name", async () => {
    const id = await teamWithGrace();
    const { token } = await createInvite(ada, id);
    await acceptInvite(linus, token);
    await setMemberRole(ada, id, linus, "ADMIN");

    const workspace = await getWorkspace(grace, id);
    expect(workspace?.members.map((member) => member.name)).toEqual([
      "Ada",
      "Linus",
      "Grace",
    ]);
    expect(workspace?.role).toBe("MEMBER");
    // Only admins see the invite links.
    expect(workspace?.invites).toBeNull();
  });
});

describe("someone who isn't a member", () => {
  it("can't see or change the workspace, which seems not to exist", async () => {
    const id = await teamWithGrace();

    expect(await getWorkspace(linus, id)).toBeNull();
    await expect(requireMembership(linus, id)).rejects.toEqual(notFound);
    await expect(
      renameWorkspace(linus, id, { name: "Mine now" }),
    ).rejects.toEqual(notFound);
    await expect(deleteWorkspace(linus, id)).rejects.toEqual(notFound);
    await expect(createInvite(linus, id)).rejects.toEqual(notFound);
    await expect(revokeInvites(linus, id)).rejects.toEqual(notFound);
    await expect(setMemberRole(linus, id, grace, "ADMIN")).rejects.toEqual(
      notFound,
    );
    await expect(removeMember(linus, id, grace)).rejects.toEqual(notFound);
    await expect(leaveWorkspace(linus, id)).rejects.toEqual(notFound);
    expect(await getWorkspace(ada, id)).toMatchObject({ name: "Design team" });
  });

  it("gets the same answer for a workspace that doesn't exist", async () => {
    expect(await getWorkspace(linus, "no-such-workspace")).toBeNull();
    await expect(createInvite(linus, "no-such-workspace")).rejects.toEqual(
      notFound,
    );
  });
});

describe("a member who isn't an admin", () => {
  it("can't change the workspace or its members", async () => {
    const id = await teamWithGrace();
    const onlyAdmins = rule("Only admins can do that.");

    await expect(renameWorkspace(grace, id, { name: "Ours" })).rejects.toEqual(
      onlyAdmins,
    );
    await expect(deleteWorkspace(grace, id)).rejects.toEqual(onlyAdmins);
    await expect(createInvite(grace, id)).rejects.toEqual(onlyAdmins);
    await expect(revokeInvites(grace, id)).rejects.toEqual(onlyAdmins);
    await expect(setMemberRole(grace, id, grace, "ADMIN")).rejects.toEqual(
      onlyAdmins,
    );
    await expect(removeMember(grace, id, ada)).rejects.toEqual(onlyAdmins);
  });

  it("can leave", async () => {
    const id = await teamWithGrace();
    await leaveWorkspace(grace, id);
    expect(await getWorkspace(grace, id)).toBeNull();
    expect(await listWorkspaces(grace)).toEqual([]);
  });
});

describe("invite links", () => {
  it("stores only a hash of the token", async () => {
    const { id } = await createWorkspace(ada, { name: "Design team" });
    const { token } = await createInvite(ada, id);

    const [stored] = await prisma.workspaceInvite.findMany({
      where: { workspaceId: id },
    });
    expect(stored?.tokenHash).toBe(hashInviteToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("lets someone join as a member, once", async () => {
    const now = new Date("2026-12-02T12:00:00Z");
    const { id } = await createWorkspace(ada, { name: "Design team" });
    const { token, expiresAt } = await createInvite(ada, id, now);
    expect(expiresAt).toEqual(new Date(now.getTime() + INVITE_LIFETIME_MS));

    expect(await lookupInvite(grace, token, now)).toEqual({
      status: "valid",
      workspace: { id, name: "Design team", memberCount: 1 },
      invitedBy: "Ada",
    });
    expect(await acceptInvite(grace, token, now)).toEqual({
      workspaceId: id,
      joined: true,
    });
    expect(await requireMembership(grace, id)).toEqual({ role: "MEMBER" });

    // Opening it again just says they're in.
    expect(await lookupInvite(grace, token, now)).toEqual({
      status: "member",
      workspace: { id, name: "Design team" },
    });
    expect(await acceptInvite(grace, token, now)).toEqual({
      workspaceId: id,
      joined: false,
    });
    // The same link works for others too, until it expires.
    await acceptInvite(linus, token, now);
    expect((await getWorkspace(ada, id, now))?.members).toHaveLength(3);
  });

  it("stops working after 7 days", async () => {
    const now = new Date("2026-12-02T12:00:00Z");
    const later = new Date(now.getTime() + INVITE_LIFETIME_MS);
    const { id } = await createWorkspace(ada, { name: "Design team" });
    const { token } = await createInvite(ada, id, now);

    expect(await lookupInvite(grace, token, later)).toEqual({
      status: "expired",
      workspace: { name: "Design team" },
    });
    await expect(acceptInvite(grace, token, later)).rejects.toEqual(
      new InviteUnusableError("expired"),
    );
    expect(await getWorkspace(grace, id)).toBeNull();
    expect((await getWorkspace(ada, id, later))?.invites?.active).toBe(0);
  });

  it("stops working when an admin turns the links off", async () => {
    const { id } = await createWorkspace(ada, { name: "Design team" });
    const first = await createInvite(ada, id);
    const second = await createInvite(ada, id);
    expect((await getWorkspace(ada, id))?.invites).toEqual({
      active: 2,
      lastExpiresAt: second.expiresAt,
    });

    expect(await revokeInvites(ada, id)).toEqual({ revoked: 2 });
    expect(await lookupInvite(grace, first.token)).toEqual({
      status: "revoked",
      workspace: { name: "Design team" },
    });
    await expect(acceptInvite(grace, second.token)).rejects.toEqual(
      new InviteUnusableError("revoked"),
    );
    expect((await getWorkspace(ada, id))?.invites?.active).toBe(0);

    // A new link works.
    const third = await createInvite(ada, id);
    await acceptInvite(grace, third.token);
    expect(await requireMembership(grace, id)).toEqual({ role: "MEMBER" });
  });

  it("doesn't recognize made-up tokens", async () => {
    expect(await lookupInvite(grace, newInviteToken())).toEqual({
      status: "invalid",
    });
    expect(await lookupInvite(grace, "not-a-token")).toEqual({
      status: "invalid",
    });
    await expect(acceptInvite(grace, newInviteToken())).rejects.toEqual(
      new InviteUnusableError("invalid"),
    );
  });

  it("stops working when the workspace is deleted", async () => {
    const { id } = await createWorkspace(ada, { name: "Design team" });
    const { token } = await createInvite(ada, id);
    await deleteWorkspace(ada, id);
    expect(await lookupInvite(grace, token)).toEqual({ status: "invalid" });
  });
});

describe("roles and the last admin", () => {
  it("keeps the last admin from leaving or stepping down", async () => {
    const id = await teamWithGrace();

    await expect(leaveWorkspace(ada, id)).rejects.toEqual(rule(/only admin/));
    await expect(setMemberRole(ada, id, ada, "MEMBER")).rejects.toEqual(
      rule(/at least one admin/),
    );
    await expect(removeMember(ada, id, ada)).rejects.toEqual(
      rule(/at least one admin/),
    );
    expect(await requireMembership(ada, id)).toEqual({ role: "ADMIN" });
  });

  it("lets an admin leave once someone else is an admin", async () => {
    const id = await teamWithGrace();
    await setMemberRole(ada, id, grace, "ADMIN");
    await leaveWorkspace(ada, id);

    const workspace = await getWorkspace(grace, id);
    expect(workspace?.members).toEqual([
      expect.objectContaining({ userId: grace, role: "ADMIN" }),
    ]);
  });

  it("lets an admin make another admin a member again", async () => {
    const id = await teamWithGrace();
    await setMemberRole(ada, id, grace, "ADMIN");
    await setMemberRole(grace, id, ada, "MEMBER");
    expect(await requireMembership(ada, id)).toEqual({ role: "MEMBER" });
  });

  it("never leaves a workspace without an admin, even when two act at once", async () => {
    const id = await teamWithGrace();
    await setMemberRole(ada, id, grace, "ADMIN");

    const results = await Promise.allSettled([
      setMemberRole(ada, id, grace, "MEMBER"),
      setMemberRole(grace, id, ada, "MEMBER"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const admins = await prisma.workspaceMember.count({
      where: { workspaceId: id, role: "ADMIN" },
    });
    expect(admins).toBe(1);
  });
});

describe("removing members", () => {
  it("takes away their access at once", async () => {
    const id = await teamWithGrace();
    await removeMember(ada, id, grace);

    expect(await getWorkspace(grace, id)).toBeNull();
    await expect(requireMembership(grace, id)).rejects.toEqual(notFound);
    expect((await getWorkspace(ada, id))?.members).toHaveLength(1);
  });

  it("says when they've already gone", async () => {
    const id = await teamWithGrace();
    await leaveWorkspace(grace, id);
    await expect(removeMember(ada, id, grace)).rejects.toEqual(
      expect.any(WorkspaceRuleError),
    );
  });
});

describe("renaming and deleting", () => {
  it("renames it for everyone", async () => {
    const id = await teamWithGrace();
    await renameWorkspace(ada, id, { name: "Product design" });
    expect((await listWorkspaces(grace))[0]?.name).toBe("Product design");
  });

  it("deletes it with its members and links", async () => {
    const id = await teamWithGrace();
    await createInvite(ada, id);

    expect(await deleteWorkspace(ada, id)).toEqual({ members: 2 });
    expect(await prisma.workspace.count({ where: { id } })).toBe(0);
    expect(
      await prisma.workspaceMember.count({ where: { workspaceId: id } }),
    ).toBe(0);
    expect(
      await prisma.workspaceInvite.count({ where: { workspaceId: id } }),
    ).toBe(0);
    expect(await listWorkspaces(grace)).toEqual([]);
  });
});
