import { render, screen } from "@testing-library/react";
import { Library } from "lucide-react";
import { describe, expect, it } from "vitest";

import { AllPromptsLink, EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("shows the title and description", () => {
    render(
      <EmptyState
        icon={Library}
        title="Your library is empty"
        description="Prompts you save will show up here."
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Your library is empty" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Prompts you save will show up here."),
    ).toBeInTheDocument();
  });

  it("renders extra content such as a button", () => {
    render(
      <EmptyState icon={Library} title="Nothing here">
        <button type="button">Create a prompt</button>
      </EmptyState>,
    );

    expect(
      screen.getByRole("button", { name: "Create a prompt" }),
    ).toBeInTheDocument();
  });

  it("can be the page's main heading", () => {
    render(<EmptyState icon={Library} heading="h1" title="Page not found" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument();
  });
});

describe("AllPromptsLink", () => {
  it("goes back to the library", () => {
    render(<AllPromptsLink />);

    expect(screen.getByRole("link", { name: "All prompts" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
