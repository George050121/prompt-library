import { render, screen } from "@testing-library/react";
import { Library } from "lucide-react";
import { describe, expect, it } from "vitest";

import { EmptyState } from "./empty-state";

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
});
