import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { hideGetStartedAction } from "@/lib/get-started/actions";
import type { GetStartedState } from "@/lib/get-started/steps";
import { axeViolations } from "@/test/axe";

import { GetStartedCard } from "./get-started-card";

vi.mock("@/lib/get-started/actions", () => ({
  hideGetStartedAction: vi.fn(),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/workspaces/actions", () => ({
  createWorkspaceAction: vi.fn(),
}));

const hide = vi.mocked(hideGetStartedAction);

beforeEach(() => {
  hide.mockReset();
});

const nothingDone: GetStartedState["done"] = {
  add: false,
  use: false,
  improve: false,
  version: false,
  share: false,
};

const prompt = { id: "p1", title: "Debug an error" };

function renderCard(
  done: Partial<GetStartedState["done"]> = {},
  {
    tryPrompt = prompt,
    claudeReady = true,
  }: {
    tryPrompt?: GetStartedState["tryPrompt"];
    claudeReady?: boolean;
  } = {},
) {
  return render(
    <>
      <GetStartedCard
        done={{ ...nothingDone, ...done }}
        tryPrompt={tryPrompt}
        claudeReady={claudeReady}
      />
      <Toaster />
    </>,
  );
}

const guide = () => screen.getByRole("region", { name: "Get started" });
const steps = () =>
  within(guide())
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);

describe("GetStartedCard", () => {
  it("lists the five steps for a new user, none done", () => {
    renderCard({}, { tryPrompt: null });

    expect(guide()).toHaveTextContent("0 of 5 done");
    expect(steps()).toEqual([
      "Add some prompts",
      "Fill in and copy a prompt",
      "Improve a prompt with Claude",
      "Edit and keep every version",
      "Share with your team",
    ]);
    // With no prompts yet, there's nothing to open, but Discover has some
    // to take, and a workspace can be made.
    expect(
      within(guide())
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([["Browse Discover", "/discover"]]);
    expect(
      within(guide()).getByRole("button", { name: "Create a workspace" }),
    ).toBeVisible();
  });

  it("ticks the steps that are done and drops their descriptions", () => {
    renderCard({ add: true, share: true });

    expect(guide()).toHaveTextContent("2 of 5 done");
    expect(steps()).toEqual([
      "Add some prompts (done)",
      "Fill in and copy a prompt",
      "Improve a prompt with Claude",
      "Edit and keep every version",
      "Share with your team (done)",
    ]);
    expect(guide()).not.toHaveTextContent("ready-made starter prompts");
    expect(guide()).not.toHaveTextContent("Make a workspace");
    expect(
      within(guide()).queryByRole("button", { name: "Create a workspace" }),
    ).toBeNull();
    expect(guide()).toHaveTextContent("Choose Copy… on a prompt");
  });

  it("links the steps left to a prompt to try them on", () => {
    renderCard({ add: true });

    const links = within(guide()).getAllByRole("link");
    expect(
      links.map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Open “Debug an error”", "/prompts/p1"],
      ["Open “Debug an error”", "/prompts/p1"],
      ["Edit “Debug an error”", "/prompts/p1/edit"],
    ]);
  });

  it("shortens a long prompt title in its links", () => {
    renderCard(
      { add: true, use: true, improve: true },
      {
        tryPrompt: {
          id: "p2",
          title: "Turn meeting notes into action items and owners",
        },
      },
    );

    expect(
      within(guide()).getByRole("link", { name: /^Edit “/ }),
    ).toHaveTextContent("Edit “Turn meeting notes into action…”");
  });

  it("leaves out the Claude step when Claude isn't set up", () => {
    renderCard({ add: true }, { claudeReady: false });

    expect(guide()).toHaveTextContent("1 of 4 done");
    expect(steps()).not.toContain("Improve a prompt with Claude");
  });

  it("says when every step is done", () => {
    renderCard(
      { add: true, use: true, version: true, share: true },
      { claudeReady: false },
    );

    expect(
      screen.getByRole("region", { name: "You’re all set" }),
    ).toHaveTextContent("You’ve tried everything in this guide.");
    expect(screen.queryAllByRole("heading", { level: 3 })).toEqual([]);
  });

  it("hides the guide, and says how to bring it back", async () => {
    hide.mockResolvedValue();
    renderCard();

    await userEvent.click(screen.getByRole("button", { name: "Hide guide" }));

    expect(hide).toHaveBeenCalledOnce();
    expect(
      await screen.findByText(
        "Hid the guide. To see it again, choose Get started guide in your user menu.",
      ),
    ).toBeInTheDocument();
  });

  it("says so when it can't hide the guide", async () => {
    hide.mockRejectedValue(new Error("offline"));
    renderCard();

    await userEvent.click(screen.getByRole("button", { name: "Hide guide" }));

    expect(
      await screen.findByText(
        "Couldn’t hide the guide. Check your connection and try again.",
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Hide guide" })).toBeEnabled(),
    );
  });

  it("has no accessibility problems axe can find", async () => {
    const { container } = renderCard({ add: true });

    expect(await axeViolations(container)).toEqual([]);
  });
});
