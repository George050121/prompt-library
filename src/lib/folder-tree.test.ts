import { describe, expect, it } from "vitest";

import { folderOptions, folderTrail } from "./folder-tree";

const folder = (
  id: string,
  name: string,
  parentId: string | null = null,
  sortOrder = 0,
) => ({ id, name, parentId, sortOrder });

describe("folderOptions", () => {
  it("lists folders in tree order with their full paths", () => {
    expect(
      folderOptions([
        folder("emails", "Emails", "work"),
        folder("personal", "Personal", null, 1),
        folder("work", "Work", null, 0),
        folder("meetings", "Meetings", "work"),
        folder("weekly", "Weekly", "meetings"),
      ]),
    ).toEqual([
      { id: "work", path: "Work" },
      { id: "emails", path: "Work / Emails" },
      { id: "meetings", path: "Work / Meetings" },
      { id: "weekly", path: "Work / Meetings / Weekly" },
      { id: "personal", path: "Personal" },
    ]);
  });

  it("puts a folder whose parent is missing at the top level", () => {
    expect(folderOptions([folder("orphan", "Orphan", "gone")])).toEqual([
      { id: "orphan", path: "Orphan" },
    ]);
  });
});

describe("folderTrail", () => {
  const folders = [
    folder("work", "Work"),
    folder("meetings", "Meetings", "work"),
    folder("weekly", "Weekly", "meetings"),
  ];

  it("lists the folder's parents from the top level down", () => {
    expect(folderTrail(folders, "weekly")).toEqual([
      { id: "work", name: "Work" },
      { id: "meetings", name: "Meetings" },
      { id: "weekly", name: "Weekly" },
    ]);
    expect(folderTrail(folders, "work")).toEqual([
      { id: "work", name: "Work" },
    ]);
  });

  it("is empty for a folder that isn't there", () => {
    expect(folderTrail(folders, "gone")).toEqual([]);
  });

  it("stops on a loop instead of running forever", () => {
    const loop = [folder("a", "A", "b"), folder("b", "B", "a")];
    expect(folderTrail(loop, "a").length).toBeLessThanOrEqual(21);
  });
});
