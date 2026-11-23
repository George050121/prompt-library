import { describe, expect, it } from "vitest";

import {
  availableName,
  buildFolderTree,
  descendantIds,
  findFolderPath,
  folderDepth,
  folderOptions,
  folderTrail,
  sameFolderName,
  subtreeHeight,
  treeIds,
  treeOptions,
} from "./folder-tree";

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

describe("buildFolderTree", () => {
  const counted = (row: ReturnType<typeof folder>, promptCount = 0) => ({
    ...row,
    promptCount,
  });

  it("nests folders under their parents, in order, with prompt counts", () => {
    expect(
      buildFolderTree([
        counted(folder("emails", "Emails", "work", 1), 3),
        counted(folder("personal", "Personal", null, 1)),
        counted(folder("work", "Work", null, 0), 2),
        counted(folder("drafts", "Drafts", "work", 0), 1),
      ]),
    ).toEqual([
      {
        id: "work",
        name: "Work",
        parentId: null,
        promptCount: 2,
        children: [
          {
            id: "drafts",
            name: "Drafts",
            parentId: "work",
            promptCount: 1,
            children: [],
          },
          {
            id: "emails",
            name: "Emails",
            parentId: "work",
            promptCount: 3,
            children: [],
          },
        ],
      },
      {
        id: "personal",
        name: "Personal",
        parentId: null,
        promptCount: 0,
        children: [],
      },
    ]);
  });

  it("sorts siblings with the same sort order by name", () => {
    const tree = buildFolderTree([
      counted(folder("b", "Beta")),
      counted(folder("a", "Alpha")),
    ]);
    expect(tree.map((node) => node.name)).toEqual(["Alpha", "Beta"]);
  });

  it("puts a folder whose parent is missing at the top level", () => {
    expect(
      buildFolderTree([counted(folder("orphan", "Orphan", "gone"))]),
    ).toEqual([
      {
        id: "orphan",
        name: "Orphan",
        parentId: null,
        promptCount: 0,
        children: [],
      },
    ]);
  });

  it("is empty when there are no folders", () => {
    expect(buildFolderTree([])).toEqual([]);
  });
});

describe("nesting helpers", () => {
  const folders = [
    folder("work", "Work"),
    folder("meetings", "Meetings", "work"),
    folder("weekly", "Weekly", "meetings"),
    folder("emails", "Emails", "work"),
    folder("personal", "Personal"),
  ];

  it("lists every folder inside a folder, parents first", () => {
    expect(descendantIds(folders, "work")).toEqual([
      "meetings",
      "emails",
      "weekly",
    ]);
    expect(descendantIds(folders, "meetings")).toEqual(["weekly"]);
    expect(descendantIds(folders, "personal")).toEqual([]);
  });

  it("counts how deep a folder sits", () => {
    expect(folderDepth(folders, "work")).toBe(1);
    expect(folderDepth(folders, "meetings")).toBe(2);
    expect(folderDepth(folders, "weekly")).toBe(3);
    expect(folderDepth(folders, "gone")).toBe(0);
  });

  it("counts how many levels a folder and its subfolders take up", () => {
    expect(subtreeHeight(folders, "work")).toBe(3);
    expect(subtreeHeight(folders, "meetings")).toBe(2);
    expect(subtreeHeight(folders, "weekly")).toBe(1);
  });

  it("stops on a loop instead of running forever", () => {
    const loop = [folder("a", "A", "b"), folder("b", "B", "a")];
    expect(descendantIds(loop, "a")).toEqual(["b"]);
    expect(folderDepth(loop, "a")).toBeLessThanOrEqual(21);
    expect(subtreeHeight(loop, "a")).toBeLessThanOrEqual(21);
  });
});

describe("folder names", () => {
  it("treats names that differ only in case as the same", () => {
    expect(sameFolderName("Work", "work")).toBe(true);
    expect(sameFolderName("Work", "Works")).toBe(false);
  });

  it("adds the first free number to a name that's taken", () => {
    expect(availableName("Emails", ["Drafts"], 100)).toBe("Emails");
    expect(availableName("Emails", ["emails"], 100)).toBe("Emails (2)");
    expect(availableName("Emails", ["Emails", "Emails (2)"], 100)).toBe(
      "Emails (3)",
    );
  });

  it("shortens a long name to fit the number", () => {
    const name = "x".repeat(100);
    const result = availableName(name, [name], 100);
    expect(result).toBe(`${"x".repeat(96)} (2)`);
    expect(result).toHaveLength(100);
  });
});

describe("findFolderPath and treeIds", () => {
  const node = (
    id: string,
    children: ReturnType<typeof buildFolderTree> = [],
  ) => ({ id, name: id, parentId: null, promptCount: 0, children });
  const tree = [
    node("work", [node("emails", [node("drafts")]), node("meetings")]),
    node("personal"),
  ];

  it("finds the folders from the top level down to one", () => {
    expect(findFolderPath(tree, "drafts").map((step) => step.id)).toEqual([
      "work",
      "emails",
      "drafts",
    ]);
    expect(findFolderPath(tree, "personal").map((step) => step.id)).toEqual([
      "personal",
    ]);
    expect(findFolderPath(tree, "missing")).toEqual([]);
  });

  it("lists a folder and every folder inside it", () => {
    expect(treeIds(tree.slice(0, 1))).toEqual([
      "work",
      "emails",
      "drafts",
      "meetings",
    ]);
  });
});

describe("treeOptions", () => {
  it("lists a nested tree's folders in order with their paths", () => {
    const node = (
      id: string,
      children: ReturnType<typeof buildFolderTree> = [],
    ) => ({ id, name: id, parentId: null, promptCount: 0, children });
    expect(
      treeOptions([node("Work", [node("Emails")]), node("Personal")]),
    ).toEqual([
      { id: "Work", path: "Work" },
      { id: "Emails", path: "Work / Emails" },
      { id: "Personal", path: "Personal" },
    ]);
  });
});
