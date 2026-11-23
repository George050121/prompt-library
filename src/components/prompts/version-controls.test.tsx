import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VersionControls } from "./version-controls";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("VersionControls", () => {
  it("offers every other version to compare with", () => {
    render(
      <VersionControls
        promptId="p1"
        versions={[4, 3, 2, 1]}
        selected={3}
        compare={null}
        view="inline"
      />,
    );

    const select = screen.getByRole("combobox", { name: "Compare with" });
    expect(
      [...(select as HTMLSelectElement).options].map((option) => option.text),
    ).toEqual([
      "Nothing",
      "Version 4 (current)",
      "Version 2 (previous)",
      "Version 1",
    ]);
    expect(select).toHaveValue("");
    // Nothing to show side by side until there's a comparison.
    expect(screen.queryByRole("group", { name: "Show changes" })).toBeNull();
  });

  it("opens the comparison you pick, keeping the view", async () => {
    const user = userEvent.setup();
    render(
      <VersionControls
        promptId="p1"
        versions={[4, 3, 2, 1]}
        selected={3}
        compare={null}
        view="split"
      />,
    );

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Compare with" }),
      "2",
    );

    expect(push).toHaveBeenCalledWith(
      "/prompts/p1/history?version=3&compare=2&view=split",
      { scroll: false },
    );
  });

  it("switches between inline and side by side", () => {
    render(
      <VersionControls
        promptId="p1"
        versions={[2, 1]}
        selected={2}
        compare={1}
        view="inline"
      />,
    );

    expect(screen.getByRole("link", { name: "Inline" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("link", { name: "Side by side" })).toHaveAttribute(
      "href",
      "/prompts/p1/history?version=2&compare=1&view=split",
    );
  });
});
