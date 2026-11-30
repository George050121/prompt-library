import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { OptimizationSummary } from "@/lib/optimizations/service";

import { OptimizationList } from "./optimization-list";

const now = new Date("2026-11-30T12:00:00Z");

const run = (overrides: Partial<OptimizationSummary>): OptimizationSummary => ({
  id: "r1",
  goal: null,
  summary: "Made it clearer.",
  status: "PENDING",
  model: "claude-opus-5-5",
  inputVersion: 1,
  resultVersion: null,
  createdAt: new Date("2026-11-30T09:00:00Z"),
  ...overrides,
});

describe("OptimizationList", () => {
  it("shows each run's status, goal, summary, date, version and model", () => {
    render(
      <OptimizationList
        promptId="p1"
        now={now}
        runs={[
          run({
            id: "r2",
            goal: "shorter",
            summary: "Cut the intro.",
            status: "ACCEPTED",
            inputVersion: 2,
            resultVersion: 3,
          }),
          run({ id: "r1", status: "DISCARDED" }),
        ]}
      />,
    );
    const [accepted, discarded] = screen.getAllByRole("listitem");

    expect(within(accepted!).getByText("Accepted")).toBeInTheDocument();
    expect(within(accepted!).getByText("shorter")).toBeInTheDocument();
    expect(
      within(accepted!).getByRole("link", { name: "Cut the intro." }),
    ).toHaveAttribute("href", "/prompts/p1/optimizations/r2");
    expect(accepted).toHaveTextContent(
      "3 hours ago·From version 2·Claude Opus 5.5·Saved as version 3",
    );
    expect(
      within(accepted!).getByRole("link", { name: "Saved as version 3" }),
    ).toHaveAttribute("href", "/prompts/p1/history?version=3");

    expect(within(discarded!).getByText("Discarded")).toBeInTheDocument();
    expect(
      within(discarded!).getByText("No particular goal"),
    ).toBeInTheDocument();
    expect(
      within(discarded!).queryByRole("link", { name: /Saved as/ }),
    ).not.toBeInTheDocument();
  });
});
