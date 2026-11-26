import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { diffText } from "@/lib/prompts/diff";

import { DiffLines, VersionDiff } from "./version-diff";

const before = { version: 1, title: "Weekly plan" };
const after = { version: 3, title: "Weekly plan v2" };

function renderDiff(
  beforeBody: string,
  afterBody: string,
  view: "inline" | "split" = "inline",
  titles = { before, after },
) {
  return render(
    <VersionDiff
      before={titles.before}
      after={titles.after}
      diff={diffText(beforeBody, afterBody)}
      view={view}
    />,
  );
}

describe("VersionDiff", () => {
  it("shows removed and added lines, labeled for screen readers", () => {
    const { container } = renderDiff(
      "Plan my week.\nBe brief.",
      "Plan my week.\nBe very brief.",
    );

    expect(
      screen.getByText("Changes from version 1 to version 3"),
    ).toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
    expect(screen.getByText("−1")).toBeInTheDocument();
    const lines = container.querySelector('[data-view="inline"]');
    expect(lines?.querySelector("del")).toHaveTextContent("Removed: Be brief.");
    expect(lines?.querySelector("ins")).toHaveTextContent(
      "Added: Be very brief.",
    );
  });

  it("shows the old and new title when the title changed", () => {
    renderDiff("Same", "Same");

    expect(screen.getByText("Title was").nextElementSibling).toHaveTextContent(
      "Weekly plan",
    );
    expect(screen.getByText("Title is").nextElementSibling).toHaveTextContent(
      "Weekly plan v2",
    );
  });

  it("says so when nothing changed", () => {
    renderDiff("Same text", "Same text", "inline", {
      before,
      after: { ...after, title: before.title },
    });

    expect(
      screen.getByText("These versions have the same title and text."),
    ).toBeInTheDocument();
  });

  it("can show the versions side by side", () => {
    const { container } = renderDiff("A\nB", "A\nB2\nC", "split");

    const split = container.querySelector('[data-view="split"]');
    expect(split).not.toBeNull();
    expect(split?.querySelectorAll("del")).toHaveLength(1);
    expect(split?.querySelectorAll("ins")).toHaveLength(2);
  });
});

describe("DiffLines", () => {
  const columns: [string, string] = ["Original (version 2)", "Optimized"];

  it("labels the two columns side by side", () => {
    const { container } = render(
      <DiffLines diff={diffText("A", "B")} view="split" columns={columns} />,
    );

    const split = container.querySelector('[data-view="split"]');
    expect(split).toHaveTextContent(/^Original \(version 2\)Optimized/);
  });

  it("says which text is which inline", () => {
    render(
      <DiffLines diff={diffText("A", "B")} view="inline" columns={columns} />,
    );

    expect(screen.getByText("Original (version 2)")).toBeInTheDocument();
    expect(screen.getByText("Optimized")).toBeInTheDocument();
  });
});
