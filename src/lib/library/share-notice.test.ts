import { describe, expect, it } from "vitest";

import { ownLibrary, workspaceLibrary } from "@/test/libraries";

import { audience, shareNotice } from "./share-notice";

const own = ownLibrary();
const design = workspaceLibrary("design", "Design team", {
  otherMembers: ["Ada", "Grace"],
});
const sales = workspaceLibrary("sales", "Sales", {
  otherMembers: ["Linus", "Margaret", "Barbara"],
  memberCount: 6,
});
const solo = workspaceLibrary("solo", "Side project");
const libraries = [own, design, sales, solo];

describe("audience", () => {
  it("names the people in a workspace, counting the rest", () => {
    expect(audience(design)).toBe("you, Ada and Grace");
    expect(audience(sales)).toBe("you, Linus, Margaret, Barbara and 2 others");
    expect(
      audience(
        workspaceLibrary("w", "W", { otherMembers: ["Ada"], memberCount: 3 }),
      ),
    ).toBe("you, Ada and 1 other");
  });
});

describe("shareNotice", () => {
  it("asks nothing when everything is there already", () => {
    expect(shareNotice(design, ["design"], libraries, "it")).toBeNull();
    expect(shareNotice(own, [null, null], libraries, "them")).toBeNull();
  });

  it("asks before sharing with a workspace, saying who will see it", () => {
    expect(shareNotice(design, [null], libraries, "it")).toEqual({
      title: "Share with Design team?",
      description:
        "Everyone in Design team will be able to see, change and use it: you, Ada and Grace.",
      action: "Share with Design team",
    });
  });

  it("says when you're the only one in the workspace so far", () => {
    expect(
      shareNotice(solo, [null], libraries, "the folder and everything in it")
        ?.description,
    ).toBe(
      "You’re the only one in Side project so far: everyone you invite will be able to see, change and use the folder and everything in it.",
    );
  });

  it("says who stops seeing it when it moves from one workspace to another", () => {
    expect(shareNotice(sales, ["design", null], libraries, "them")).toEqual({
      title: "Move to Sales?",
      description:
        "Everyone in Sales will be able to see, change and use them: you, Linus, Margaret, Barbara and 2 others. People in Design team who aren’t in Sales won’t see them any more.",
      action: "Move to Sales",
    });
  });

  it("asks before taking things out of a workspace", () => {
    expect(shareNotice(own, ["design"], libraries, "it")).toEqual({
      title: "Move to your library?",
      description:
        "Only you will see it. It leaves Design team, so the other people there won’t see it any more.",
      action: "Move to your library",
    });
    expect(
      shareNotice(own, ["design", "sales"], libraries, "them")?.description,
    ).toBe(
      "Only you will see them. They leave Design team and Sales, so the other people there won’t see them any more.",
    );
  });
});
