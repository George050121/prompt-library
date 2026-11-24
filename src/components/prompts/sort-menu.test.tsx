import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { setLibrarySortAction } from "@/lib/prompts/actions";
import type { PromptSort } from "@/lib/prompts/schemas";

import { SortMenu } from "./sort-menu";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => router,
}));

vi.mock("@/lib/prompts/actions", () => ({
  setLibrarySortAction: vi.fn(),
}));

const action = vi.mocked(setLibrarySortAction);

beforeEach(() => {
  router.push.mockClear();
  action.mockReset();
});

const hrefs: Record<PromptSort, string> = {
  updated: "/folders/f1?sort=updated&view=list",
  created: "/folders/f1?sort=created&view=list",
  title: "/folders/f1?sort=title&view=list",
  "most-used": "/folders/f1?sort=most-used&view=list",
  "recently-used": "/folders/f1?sort=recently-used&view=list",
};

function renderMenu(sort: PromptSort = "updated") {
  const user = userEvent.setup();
  render(
    <>
      <SortMenu sort={sort} hrefs={hrefs} />
      <Toaster />
    </>,
  );
  const open = async () => {
    await user.click(screen.getByRole("button", { name: /^Sort:/ }));
    return screen.findByRole("menu");
  };
  return { user, open };
}

describe("SortMenu", () => {
  it("shows the list's sort and every sort to choose from", async () => {
    const { open } = renderMenu("title");
    expect(
      screen.getByRole("button", { name: "Sort: Title" }),
    ).toHaveTextContent("Title");

    const menu = await open();
    const options = within(menu).getAllByRole("menuitemradio");
    expect(options.map((option) => option.textContent)).toEqual([
      "Last updated",
      "Date created",
      "Title",
      "Most used",
      "Recently used",
    ]);
    expect(
      within(menu).getByRole("menuitemradio", { name: "Title" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("goes to the list with the sort chosen, and remembers it", async () => {
    action.mockResolvedValue({ ok: true, data: null });
    const { user, open } = renderMenu();
    const menu = await open();
    await user.click(
      within(menu).getByRole("menuitemradio", { name: "Most used" }),
    );

    expect(router.push).toHaveBeenCalledWith(hrefs["most-used"], {
      scroll: false,
    });
    expect(action).toHaveBeenCalledWith("most-used");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("says so when it can't remember the sort", async () => {
    action.mockResolvedValue({
      ok: false,
      error: "invalid",
      fieldErrors: { sort: ["Choose one of the sorts."] },
    });
    const { user, open } = renderMenu();
    await user.click(
      within(await open()).getByRole("menuitemradio", { name: "Title" }),
    );
    expect(
      await screen.findByText(
        "Couldn't save this sort for next time. Try again.",
      ),
    ).toBeInTheDocument();
    // The list still changes: the sort is in its URL.
    expect(router.push).toHaveBeenCalledWith(hrefs.title, { scroll: false });
  });

  it("says so when it can't reach the server", async () => {
    // The toast from the test before may still be showing, so this checks the
    // call rather than the text.
    const error = vi.spyOn(toast, "error");
    action.mockRejectedValue(new Error("Failed to fetch"));
    const { user, open } = renderMenu();
    await user.click(
      within(await open()).getByRole("menuitemradio", {
        name: "Recently used",
      }),
    );
    await waitFor(() =>
      expect(error).toHaveBeenCalledWith(
        "Couldn't save this sort for next time. Try again.",
      ),
    );
    error.mockRestore();
  });
});
