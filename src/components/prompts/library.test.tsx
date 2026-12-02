import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { recordPromptCopyAction } from "@/lib/prompts/actions";
import type { PromptSort } from "@/lib/prompts/schemas";
import type { PromptDTO } from "@/lib/prompts/service";
import { ownLibrary } from "@/test/libraries";

import { Pagination, ViewToggle } from "./library-controls";
import { PromptCard } from "./prompt-card";
import { PromptList } from "./prompt-list";

vi.mock("@/lib/prompts/actions", () => ({
  recordPromptCopyAction: vi.fn(),
  setPromptFavoriteAction: vi.fn(),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const options = {
  folders: [{ id: "f1", path: "Emails" }],
  categories: [],
  tags: [],
};
const libraries = [ownLibrary(options.folders)];

const recordCopyAction = vi.mocked(recordPromptCopyAction);

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const now = new Date("2026-11-22T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

function makePrompt(overrides: Partial<PromptDTO> = {}): PromptDTO {
  return {
    id: "p1",
    workspaceId: null,
    workspace: null,
    title: "Follow-up email after a meeting",
    body: "You are writing a follow-up email.\n\nRecipient: {{name}}\nTopic: {{topic}}",
    description: null,
    folder: { id: "f1", name: "Emails" },
    category: { id: "c1", name: "Writing", color: "blue" },
    tags: [
      { id: "t1", name: "email" },
      { id: "t2", name: "meeting" },
      { id: "t3", name: "summary" },
      { id: "t4", name: "tone" },
    ],
    isFavorite: true,
    usageCount: 14,
    lastUsedAt: null,
    versionCount: 2,
    createdAt: new Date(now.getTime() - 10 * DAY),
    updatedAt: new Date(now.getTime() - 3 * DAY),
    ...overrides,
  };
}

/** The card around the title link. */
const card = () =>
  screen
    .getByRole("link", { name: "Follow-up email after a meeting" })
    .closest("div.rounded-xl");

describe("PromptCard", () => {
  it("shows the title, the start of the prompt and its details, and links to it", () => {
    render(
      <PromptCard prompt={makePrompt()} now={now} libraries={libraries} />,
    );

    // The title's link opens the prompt; it's stretched over the whole card.
    const link = screen.getByRole("link", {
      name: "Follow-up email after a meeting",
    });
    expect(link).toHaveAttribute("href", "/prompts/p1");
    expect(
      screen.getByRole("heading", { name: "Follow-up email after a meeting" }),
    ).toContainElement(link);
    expect(card()).toHaveTextContent("You are writing a follow-up email.");
    expect(card()).toHaveTextContent("Writing");
    expect(card()).toHaveTextContent("Emails");
    expect(screen.getByText("3 days ago")).toHaveAttribute(
      "dateTime",
      "2026-11-19T12:00:00.000Z",
    );
    expect(
      screen.getByRole("button", {
        name: "Favorite “Follow-up email after a meeting”",
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("copies the prompt from its button, outside the card's link", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    recordCopyAction.mockResolvedValue({ ok: true, data: null });
    // No variables, so it copies straight away (see copy-button.test.tsx).
    const prompt = makePrompt({ body: "Summarize these notes." });
    render(<PromptCard prompt={prompt} now={now} libraries={libraries} />);

    const copy = screen.getByRole("button", {
      name: "Copy “Follow-up email after a meeting”",
    });
    expect(
      screen.getByRole("link", { name: "Follow-up email after a meeting" }),
    ).not.toContainElement(copy);
    await user.click(copy);

    expect(writeText).toHaveBeenCalledWith(prompt.body);
    expect(recordCopyAction).toHaveBeenCalledWith("p1");
  });

  it("shows three tags and a count for the rest", () => {
    render(
      <PromptCard prompt={makePrompt()} now={now} libraries={libraries} />,
    );

    const tags = screen.getByRole("list", { name: "Tags" });
    expect(
      within(tags)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["#email", "#meeting", "#summary", "+1"]);
  });

  it("links each tag to its prompts, outside the card's link", () => {
    render(
      <PromptCard prompt={makePrompt()} now={now} libraries={libraries} />,
    );

    const tag = screen.getByRole("link", { name: "#email" });
    expect(tag).toHaveAttribute("href", "/tags/t1");
    expect(
      screen.getByRole("link", { name: "Follow-up email after a meeting" }),
    ).not.toContainElement(tag);
  });

  it("leaves out what a prompt doesn't have", () => {
    render(
      <PromptCard
        prompt={makePrompt({
          folder: null,
          category: null,
          tags: [],
          isFavorite: false,
        })}
        now={now}
        libraries={libraries}
      />,
    );

    expect(
      screen.queryByRole("list", { name: "Tags" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Writing")).not.toBeInTheDocument();
    expect(screen.queryByText("Emails")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Favorite/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("a card under each sort", () => {
  const detail = (sort: PromptSort, overrides: Partial<PromptDTO> = {}) => {
    render(
      <PromptCard
        prompt={makePrompt(overrides)}
        sort={sort}
        now={now}
        libraries={libraries}
      />,
    );
    return card()!;
  };

  it("shows when it was updated, also when sorted by title", () => {
    expect(detail("title")).toHaveTextContent("3 days ago");
  });

  it("shows when it was created", () => {
    expect(detail("created")).toHaveTextContent("Created last week");
    expect(screen.getByText("Created last week")).toHaveAttribute(
      "dateTime",
      "2026-11-12T12:00:00.000Z",
    );
  });

  it("shows how often it was used", () => {
    const lastUsedAt = new Date(now.getTime() - 2 * DAY);
    expect(detail("most-used", { lastUsedAt })).toHaveTextContent(
      "Used 14 times",
    );
    expect(screen.getByText("Used 14 times")).toHaveAttribute(
      "title",
      expect.stringMatching(/^Last used Nov 20, 2026/),
    );
  });

  it("shows when it was used last", () => {
    const lastUsedAt = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    expect(detail("recently-used", { lastUsedAt })).toHaveTextContent(
      "Used 2 hours ago",
    );
  });

  it("says when it hasn't been used", () => {
    expect(
      detail("recently-used", { usageCount: 0, lastUsedAt: null }),
    ).toHaveTextContent("Not used yet");
  });
});

describe("PromptList", () => {
  it("renders one linked row per prompt, with the first line of each prompt", () => {
    render(
      <PromptList
        prompts={[
          makePrompt(),
          makePrompt({
            id: "p2",
            title: "Debug an error",
            body: "I'm getting this error:\n{{error}}",
          }),
        ]}
        now={now}
        options={options}
        libraries={libraries}
      />,
    );

    // Each row's title link opens the prompt; tags have links of their own.
    const links = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/prompts/"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/prompts/p1",
      "/prompts/p2",
    ]);
    expect(links[1]).toHaveAccessibleName("Debug an error");
    const row = screen
      .getAllByRole("listitem")
      .find((item) => item.contains(links[1] ?? null));
    expect(row).toHaveTextContent("I'm getting this error:");
    expect(row).not.toHaveTextContent("{{error}}");
    expect(
      screen
        .getAllByRole("button", { name: /^Copy/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Copy “Follow-up email after a meeting”",
      "Copy “Debug an error”",
    ]);
  });

  it("ends each row with what the sort goes by", () => {
    render(
      <PromptList
        prompts={[
          makePrompt(),
          makePrompt({ id: "p2", title: "Debug an error", usageCount: 0 }),
        ]}
        sort="most-used"
        now={now}
        options={options}
        libraries={libraries}
      />,
    );
    const rows = screen
      .getAllByRole("listitem")
      .filter((item) =>
        within(item).queryByRole("checkbox", { name: /^Select/ }),
      );
    expect(rows[0]).toHaveTextContent("Used 14 times");
    expect(rows[1]).toHaveTextContent("Not used yet");
  });
});

describe("ViewToggle", () => {
  it("marks the current view and keeps the page when switching", () => {
    render(
      <ViewToggle params={{ view: "grid", page: 2, subfolders: false }} />,
    );

    expect(screen.getByRole("link", { name: "Grid" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("link", { name: "List" })).toHaveAttribute(
      "href",
      "/?view=list&page=2",
    );
  });
});

describe("Pagination", () => {
  it("is hidden when everything fits on one page", () => {
    const { container } = render(
      <Pagination
        params={{ view: "grid", page: 1, subfolders: false }}
        total={21}
        pageSize={24}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("links to the previous and next pages, keeping the view", () => {
    render(
      <Pagination
        params={{ view: "list", page: 2, subfolders: false }}
        total={60}
        pageSize={24}
      />,
    );

    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/?view=list",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/?view=list&page=3",
    );
  });

  it("disables Next on the last page", () => {
    render(
      <Pagination
        params={{ view: "grid", page: 3, subfolders: false }}
        total={60}
        pageSize={24}
      />,
    );

    expect(
      screen.queryByRole("link", { name: "Next" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Next").closest("[aria-disabled]")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
