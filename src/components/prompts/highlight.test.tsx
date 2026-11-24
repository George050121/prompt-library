import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Highlight } from "./highlight";
import { TagList } from "./prompt-meta";

const marked = (container: HTMLElement) =>
  [...container.querySelectorAll("mark")].map((mark) => mark.textContent);

describe("Highlight", () => {
  it("marks the words that matched", () => {
    const { container } = render(
      <p>
        <Highlight
          text="Follow-up email to {{name}}, by email"
          matches={new Set(["email", "follow"])}
        />
      </p>,
    );
    expect(container).toHaveTextContent(
      "Follow-up email to {{name}}, by email",
    );
    expect(marked(container)).toEqual(["Follow", "email", "email"]);
  });

  it("shows the text as it is without a search", () => {
    const { container } = render(
      <p>
        <Highlight text="Follow-up email" />
      </p>,
    );
    expect(container).toHaveTextContent("Follow-up email");
    expect(marked(container)).toEqual([]);
  });
});

describe("TagList on a search result", () => {
  const tags = [
    { id: "t1", name: "design" },
    { id: "t2", name: "seo" },
    { id: "t3", name: "code-review" },
  ];

  it("shows the matching tags first, marked", () => {
    const { container } = render(
      <TagList tags={tags} max={2} matches={new Set(["review"])} />,
    );
    const list = screen.getByRole("list", { name: "Tags" });
    expect(
      within(list)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["#code-review", "#design"]);
    expect(marked(container)).toEqual(["review"]);
    expect(within(list).getByText("+1")).toHaveAttribute("title", "#seo");
  });

  it("keeps their order otherwise", () => {
    render(<TagList tags={tags} max={2} />);
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["#design", "#seo"],
    );
  });
});
