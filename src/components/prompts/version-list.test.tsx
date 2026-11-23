import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { VersionList } from "./version-list";

const now = new Date("2026-11-23T12:00:00Z");
const HOUR = 60 * 60 * 1000;

const versions = [
  {
    id: "v3",
    version: 3,
    title: "Plan",
    source: "RESTORED" as const,
    note: "Restored from version 1",
    createdAt: new Date(now.getTime() - HOUR),
  },
  {
    id: "v2",
    version: 2,
    title: "Plan v2",
    source: "MANUAL" as const,
    note: null,
    createdAt: new Date(now.getTime() - 3 * HOUR),
  },
  {
    id: "v1",
    version: 1,
    title: "Plan",
    source: "MANUAL" as const,
    note: "First draft",
    createdAt: new Date(now.getTime() - 5 * HOUR),
  },
];

describe("VersionList", () => {
  it("links each version, newest first, marking the current and open ones", () => {
    render(
      <VersionList
        promptId="p1"
        versions={versions}
        selected={2}
        view="split"
        now={now}
      />,
    );

    const links = within(
      screen.getByRole("navigation", { name: "3 versions" }),
    ).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/prompts/p1/history?version=3&view=split",
      "/prompts/p1/history?version=2&view=split",
      "/prompts/p1/history?version=1&view=split",
    ]);
    expect(links[0]).toHaveTextContent(
      "Version 3CurrentRestored · 1 hour agoRestored from version 1",
    );
    expect(links[1]).toHaveAttribute("aria-current", "page");
    expect(links[1]).toHaveTextContent("Edited · 3 hours ago");
    expect(links[2]).toHaveTextContent("Created · 5 hours agoFirst draft");
  });
});
