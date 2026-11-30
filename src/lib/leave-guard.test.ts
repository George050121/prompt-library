import { describe, expect, it, vi } from "vitest";

import { confirmLeave, setLeaveGuard } from "./leave-guard";

describe("leave guard", () => {
  it("lets the app leave when nothing is guarding the page", () => {
    expect(confirmLeave()).toBe(true);
  });

  it("asks the guard, and stops asking once it's removed", () => {
    const guard = vi.fn(() => false);
    const release = setLeaveGuard(guard);
    expect(confirmLeave()).toBe(false);
    expect(guard).toHaveBeenCalledOnce();
    release();
    expect(confirmLeave()).toBe(true);
  });

  it("only removes its own guard", () => {
    const releaseOld = setLeaveGuard(() => false);
    const releaseNew = setLeaveGuard(() => true);
    releaseOld();
    expect(confirmLeave()).toBe(true);
    releaseNew();
  });
});
