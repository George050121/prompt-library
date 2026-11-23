import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SubfoldersToggle } from "@/components/prompts/library-controls";
import type { FolderNode } from "@/lib/folder-tree";

import { FolderBreadcrumb } from "./folder-breadcrumb";
import { folderSummary, SubfolderList } from "./subfolder-list";

const trail = [
  { id: "work", name: "Work" },
  { id: "emails", name: "Emails" },
];

describe("FolderBreadcrumb", () => {
  it("links every step, for a prompt in a folder", () => {
    render(<FolderBreadcrumb trail={trail} />);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["All prompts", "/"],
      ["Work", "/folders/work"],
      ["Emails", "/folders/emails"],
    ]);
  });

  it("shows the current folder as text on its own page", () => {
    render(<FolderBreadcrumb trail={trail} current />);
    expect(screen.queryByRole("link", { name: "Emails" })).toBeNull();
    expect(screen.getByText("Emails")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Work" })).toHaveAttribute(
      "href",
      "/folders/work",
    );
  });
});

const folder = (
  id: string,
  promptCount: number,
  children: FolderNode[] = [],
): FolderNode => ({ id, name: id, parentId: null, promptCount, children });

describe("SubfolderList", () => {
  it("links to each subfolder with what's in it", () => {
    render(
      <SubfolderList
        folders={[
          folder("Drafts", 3, [folder("Old", 0)]),
          folder("Sent", 1),
          folder("Archive", 0),
        ]}
      />,
    );
    const section = screen.getByRole("region", { name: "Folders" });
    const links = within(section).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/folders/Drafts",
      "/folders/Sent",
      "/folders/Archive",
    ]);
    expect(links[0]).toHaveTextContent("Drafts3 prompts · 1 folder");
    expect(links[2]).toHaveTextContent("ArchiveEmpty");
  });

  it("summarizes a folder", () => {
    expect(folderSummary(folder("A", 1))).toBe("1 prompt");
    expect(
      folderSummary(folder("A", 0, [folder("B", 0), folder("C", 0)])),
    ).toBe("2 folders");
  });
});

describe("SubfoldersToggle", () => {
  it("marks the current choice and goes back to page 1 when switching", () => {
    render(
      <SubfoldersToggle
        params={{ view: "list", page: 3, subfolders: false }}
        path="/folders/work"
      />,
    );
    const group = screen.getByRole("group", { name: "Prompts to show" });
    expect(
      within(group).getByRole("link", { name: "This folder" }),
    ).toHaveAttribute("aria-current", "true");
    expect(
      within(group).getByRole("link", { name: "With subfolders" }),
    ).toHaveAttribute("href", "/folders/work?subfolders=1&view=list");
  });
});
