import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { TagInput } from "./tag-input";

const tags = [
  { id: "email", name: "email" },
  { id: "summary", name: "summary" },
  { id: "seo", name: "seo" },
  { id: "research", name: "research" },
];

/** The input with its value kept in state, as the prompt form does. */
function Harness({
  initialIds = [],
  max = 20,
  onSubmit = vi.fn(),
}: {
  initialIds?: string[];
  max?: number;
  onSubmit?: () => void;
}) {
  const [value, setValue] = useState({
    tagIds: initialIds,
    newTags: [] as string[],
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor="tags">Tags</label>
      <TagInput
        id="tags"
        tags={tags}
        selectedIds={value.tagIds}
        newTags={value.newTags}
        onChange={setValue}
        max={max}
      />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </form>
  );
}

function renderInput(props: Parameters<typeof Harness>[0] = {}) {
  const user = userEvent.setup();
  render(<Harness {...props} />);
  const input = screen.getByRole("combobox", { name: "Tags" });
  const value = () =>
    JSON.parse(screen.getByTestId("value").textContent ?? "{}") as {
      tagIds: string[];
      newTags: string[];
    };
  const chips = () =>
    screen
      .queryAllByRole("button", { name: /^Remove / })
      .map((button) => button.getAttribute("aria-label")?.slice(7));
  return { user, input, value, chips };
}

const suggestions = () =>
  within(screen.getByRole("listbox", { name: "Tag suggestions" }))
    .getAllByRole("option")
    .map((option) => option.textContent);

describe("TagInput", () => {
  it("suggests the user's tags as they type, starting with ones that begin with it", async () => {
    const { user, input } = renderInput();
    await user.type(input, "e");
    expect(suggestions()).toEqual(["#email", "#seo", "#research", "Create #e"]);
    await user.type(input, "m");
    expect(suggestions()).toEqual(["#email", "Create #em"]);
  });

  it("adds the highlighted suggestion with Enter, without submitting the form", async () => {
    const onSubmit = vi.fn();
    const { user, input, value, chips } = renderInput({ onSubmit });
    await user.type(input, "sum{Enter}");
    expect(value()).toEqual({ tagIds: ["summary"], newTags: [] });
    expect(chips()).toEqual(["#summary"]);
    expect(input).toHaveValue("");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("creates a tag from a name that doesn't exist yet", async () => {
    const { user, input, value } = renderInput();
    await user.type(input, "Quick Win{ArrowDown}");
    // The only suggestion is to create it.
    expect(suggestions()).toEqual(["Create #quick-win"]);
    await user.keyboard("{Enter}");
    expect(value()).toEqual({ tagIds: [], newTags: ["quick-win"] });
    expect(screen.getByText("(new)")).toBeInTheDocument();
  });

  it("adds every tag in pasted text, keeping what's after the last comma", async () => {
    const { user, input, value } = renderInput();
    await user.click(input);
    await user.paste("Email, brand new, SEO, half");
    expect(value()).toEqual({
      tagIds: ["email", "seo"],
      newTags: ["brand-new"],
    });
    expect(input).toHaveValue(" half");
  });

  it("removes tags with their button or Backspace in the empty box", async () => {
    const { user, input, value } = renderInput({
      initialIds: ["email", "seo"],
    });
    await user.click(screen.getByRole("button", { name: "Remove #email" }));
    expect(value().tagIds).toEqual(["seo"]);
    expect(input).toHaveFocus();

    await user.keyboard("{Backspace}");
    expect(value().tagIds).toEqual([]);
  });

  it("doesn't offer tags that are already chosen", async () => {
    const { user, input } = renderInput({ initialIds: ["email"] });
    await user.type(input, "em");
    expect(suggestions()).toEqual(["Create #em"]);
    // Typing a chosen tag's name and pressing Enter does nothing.
    await user.clear(input);
    await user.type(input, "Email{Escape}{Enter}");
    expect(screen.getAllByRole("button", { name: /^Remove/ })).toHaveLength(1);
  });

  it("stops at the tag limit", async () => {
    const { user, input, value } = renderInput({
      initialIds: ["email"],
      max: 2,
    });
    await user.type(input, "seo{Enter}");
    expect(value().tagIds).toEqual(["email", "seo"]);
    expect(input).toBeDisabled();
    expect(input).toHaveAttribute("placeholder", "2 tags at most");
  });
});
