import { describe, expect, it } from "vitest";

import { hashInviteToken, isInviteToken, newInviteToken } from "./invites";
import { invitePath } from "./links";

describe("invite tokens", () => {
  it("are long, random and safe in a URL", () => {
    const token = newInviteToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isInviteToken(token)).toBe(true);
    expect(newInviteToken()).not.toBe(token);
    expect(invitePath(token)).toBe(`/join/${token}`);
  });

  it("hash to the same SHA-256 every time", () => {
    const token = newInviteToken();
    expect(hashInviteToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken(token)).toBe(hashInviteToken(token));
    expect(hashInviteToken(newInviteToken())).not.toBe(hashInviteToken(token));
  });

  it("rejects values that can't be a token", () => {
    expect(isInviteToken("")).toBe(false);
    expect(isInviteToken("abc")).toBe(false);
    expect(isInviteToken(`${newInviteToken()}x`)).toBe(false);
    expect(isInviteToken("../".repeat(15))).toBe(false);
  });
});
