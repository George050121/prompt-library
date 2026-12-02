import { describe, expect, it } from "vitest";

import {
  crossesLibraries,
  type DragItem,
  dropPlace,
  dropPosition,
  type DropTarget,
  folderDestination,
} from "./dnd";

const prompts = (
  folderIds: (string | null)[],
  workspaceIds: (string | null)[] = folderIds.map(() => null),
): DragItem => ({
  kind: "prompts",
  ids: folderIds.map((_, index) => `p${index}`),
  title: "A prompt",
  folderIds,
  workspaceIds,
});

const folderItem = (
  id: string,
  parentId: string | null,
  index: number,
  workspaceId: string | null = null,
): Extract<DragItem, { kind: "folder" }> => ({
  kind: "folder",
  id,
  name: id,
  workspaceId,
  parentId,
  index,
});

const folderTarget = (
  folderId: string,
  parentId: string | null,
  index: number,
  ancestorIds: string[] = parentId ? [parentId] : [],
  workspaceId: string | null = null,
): Extract<DropTarget, { kind: "folder" }> => ({
  kind: "folder",
  folderId,
  name: folderId,
  workspaceId,
  parentId,
  index,
  ancestorIds,
});

const unfiled = (workspaceId: string | null = null): DropTarget => ({
  kind: "unfiled",
  workspaceId,
});

const workspaceRow = (workspaceId: string): DropTarget => ({
  kind: "workspace",
  workspaceId,
  name: workspaceId,
});

// A 40px row from y = 100 to y = 140. The top and bottom 10px are its edges.
const rect = { top: 100, height: 40 };
const TOP = 105;
const MIDDLE = 120;
const BOTTOM = 135;

describe("dropPosition for prompts", () => {
  it("drops prompts into a folder or Unfiled", () => {
    expect(
      dropPosition(prompts(["a"]), folderTarget("b", null, 1), TOP, rect),
    ).toBe("inside");
    expect(dropPosition(prompts(["a", null]), unfiled(), TOP, rect)).toBe(
      "inside",
    );
  });

  it("won't drop prompts where they all already are", () => {
    expect(
      dropPosition(
        prompts(["a", "a"]),
        folderTarget("a", null, 0),
        MIDDLE,
        rect,
      ),
    ).toBeNull();
    expect(dropPosition(prompts([null]), unfiled(), MIDDLE, rect)).toBeNull();
    // One of them is elsewhere, so there's something to move.
    expect(
      dropPosition(
        prompts(["a", "b"]),
        folderTarget("a", null, 0),
        MIDDLE,
        rect,
      ),
    ).toBe("inside");
  });
});

describe("dropPosition for folders", () => {
  const work = folderItem("work", null, 0);

  it("goes above, into or below a folder depending on where the pointer is", () => {
    const personal = folderTarget("personal", null, 2);
    expect(dropPosition(work, personal, TOP, rect)).toBe("before");
    expect(dropPosition(work, personal, MIDDLE, rect)).toBe("inside");
    expect(dropPosition(work, personal, BOTTOM, rect)).toBe("after");
  });

  it("won't drop a folder on itself, into its own subfolders or on Unfiled", () => {
    expect(
      dropPosition(work, folderTarget("work", null, 0), MIDDLE, rect),
    ).toBeNull();
    const deep = folderTarget("drafts", "emails", 0, ["work", "emails"]);
    for (const y of [TOP, MIDDLE, BOTTOM]) {
      expect(dropPosition(work, deep, y, rect)).toBeNull();
    }
    expect(dropPosition(work, unfiled(), MIDDLE, rect)).toBeNull();
  });

  it("won't drop a folder into the folder it's already in", () => {
    const emails = folderItem("emails", "work", 0);
    expect(
      dropPosition(emails, folderTarget("work", null, 0), MIDDLE, rect),
    ).toBeNull();
    // Next to it is fine: that moves it out to the top level.
    expect(
      dropPosition(emails, folderTarget("work", null, 0), BOTTOM, rect),
    ).toBe("after");
  });
});

describe("drops across libraries", () => {
  it("moves prompts to another library's folder, Unfiled or workspace", () => {
    // In Unfiled in the user's own library.
    const own = prompts([null]);
    expect(dropPosition(own, unfiled("design"), MIDDLE, rect)).toBe("inside");
    expect(dropPosition(own, workspaceRow("design"), MIDDLE, rect)).toBe(
      "inside",
    );
    expect(
      dropPosition(
        own,
        folderTarget("briefs", null, 0, [], "design"),
        TOP,
        rect,
      ),
    ).toBe("inside");
    // Already in the workspace's Unfiled.
    const shared = prompts([null], ["design"]);
    expect(dropPosition(shared, unfiled("design"), MIDDLE, rect)).toBeNull();
    expect(
      dropPosition(shared, workspaceRow("design"), MIDDLE, rect),
    ).toBeNull();
    expect(dropPosition(shared, unfiled(), MIDDLE, rect)).toBe("inside");
  });

  it("only puts a folder from another library into a folder", () => {
    const own = folderItem("a", null, 0);
    const briefs = folderTarget("briefs", null, 0, [], "design");
    expect(dropPosition(own, briefs, TOP, rect)).toBe("inside");
    expect(dropPosition(own, briefs, BOTTOM, rect)).toBe("inside");
    expect(dropPosition(own, unfiled("design"), MIDDLE, rect)).toBeNull();
  });

  it("puts a folder at a workspace's top level from its row", () => {
    expect(
      dropPosition(folderItem("a", null, 0), workspaceRow("design"), TOP, rect),
    ).toBe("inside");
    // Already at the top level there.
    expect(
      dropPosition(
        folderItem("a", null, 0, "design"),
        workspaceRow("design"),
        MIDDLE,
        rect,
      ),
    ).toBeNull();
    // In one of its folders, so it can come up to the top level.
    expect(
      dropPosition(
        folderItem("a", "briefs", 0, "design"),
        workspaceRow("design"),
        MIDDLE,
        rect,
      ),
    ).toBe("inside");
  });

  it("knows when a drop moves something to another library", () => {
    expect(crossesLibraries(prompts([null]), unfiled())).toBe(false);
    expect(
      crossesLibraries(prompts([null, null], [null, "design"]), unfiled()),
    ).toBe(true);
    expect(
      crossesLibraries(
        folderItem("a", null, 0, "design"),
        workspaceRow("design"),
      ),
    ).toBe(false);
    expect(dropPlace(workspaceRow("design"))).toEqual({
      workspaceId: "design",
      folderId: null,
    });
    expect(dropPlace(folderTarget("briefs", null, 0, [], "design"))).toEqual({
      workspaceId: "design",
      folderId: "briefs",
    });
  });
});

describe("folderDestination", () => {
  it("puts a folder last inside the folder it's dropped into", () => {
    expect(
      folderDestination(
        folderItem("a", null, 0),
        folderTarget("b", null, 1),
        "inside",
      ),
    ).toEqual({ parentId: "b" });
  });

  it("puts a folder next to the one it's dropped beside", () => {
    // Moving down among the same siblings: the others shift up one place.
    const first = folderItem("a", null, 0);
    expect(
      folderDestination(first, folderTarget("c", null, 2), "before"),
    ).toEqual({ parentId: null, position: 1 });
    expect(
      folderDestination(first, folderTarget("c", null, 2), "after"),
    ).toEqual({ parentId: null, position: 2 });

    // Moving up among the same siblings.
    const last = folderItem("c", null, 2);
    expect(
      folderDestination(last, folderTarget("a", null, 0), "before"),
    ).toEqual({ parentId: null, position: 0 });
    expect(
      folderDestination(last, folderTarget("a", null, 0), "after"),
    ).toEqual({ parentId: null, position: 1 });

    // Into another parent's folders.
    expect(
      folderDestination(first, folderTarget("x", "work", 3), "after"),
    ).toEqual({ parentId: "work", position: 4 });
  });
});
