import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AppError from "./(app)/error";
import AppNotFound from "./(app)/not-found";
import RootError from "./error";
import NotFound from "./not-found";

vi.mock("next/navigation", () => ({ usePathname: () => "/prompts/p1" }));

// The pages Next.js shows when a page is missing or fails to load.

describe("not found", () => {
  it("inside the app, points to the library and the trash", () => {
    render(<AppNotFound />);

    expect(
      screen.getByRole("heading", { level: 1, name: "We couldn’t find that" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All prompts" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(
      screen.getByRole("link", { name: "Open the trash" }),
    ).toHaveAttribute("href", "/trash");
  });

  it("for an address that isn't a page, points to the library", () => {
    render(<NotFound />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All prompts" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});

describe("errors", () => {
  it.each([
    ["inside the app", AppError],
    ["outside the app", RootError],
  ])("%s, offer to try again or go back", (_, ErrorPage) => {
    render(<ErrorPage error={new Error("boom")} retry={vi.fn()} />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "This page couldn’t load",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "All prompts" }),
    ).toBeInTheDocument();
  });
});
